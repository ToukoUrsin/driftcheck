// Driftcheck service layer: reads a Confluence page, finds its claims about Jira work items,
// asks Jira for the truth, and (on request) rewrites a claim to match. Every call runs as the
// signed-in user, so people only see and fix what their own permissions allow.
import api, { route, assumeTrustedRoute } from '@forge/api';
import { extractClaims, versionFromTitle } from '../../core/extract.js';
import { normIssue, check, vnorm } from '../../core/compare.js';
import { applyFix, fixable } from '../../core/fix.js';
import { kbRows, applyNotes, noteSummary } from './kbservice.js';
import { nextCursor, compactCheck } from './sweep.js';
import { scanPages, coverageLine } from '../../core/scan.js';

const FIELDS = ['summary', 'status', 'resolution', 'resolutiondate', 'fixVersions', 'assignee', 'duedate', 'statuscategorychangedate', 'subtasks'];

async function json(res, what) {
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    const err = new Error(what + ' failed: ' + res.status + ' ' + body.slice(0, 200));
    err.status = res.status;
    throw err;
  }
  return res.status === 204 ? null : res.json();
}

/** Site base URL (for links), from Jira's serverInfo. */
let baseCache = null;
export async function siteBase() {
  if (baseCache) return baseCache;
  try {
    const j = await json(await api.asUser().requestJira(route`/rest/api/3/serverInfo`), 'serverInfo');
    baseCache = j.baseUrl;
  } catch (e) { baseCache = ''; }
  return baseCache;
}

/** Jira project keys visible to the user, so plain-text "ABC-12" only counts for real projects. */
export async function projectKeys() {
  const keys = new Set();
  let startAt = 0;
  for (let i = 0; i < 5; i++) {
    const j = await json(await api.asUser().requestJira(route`/rest/api/3/project/search?maxResults=100&startAt=${startAt}`), 'project search');
    (j.values || []).forEach((p) => keys.add(p.key));
    if (j.isLast !== false || !(j.values || []).length) break;
    startAt += j.values.length;
  }
  return keys;
}

/** Fetch issues by key (missing or hidden keys are simply absent). */
export async function fetchIssues(keys) {
  const out = {};
  const base = await siteBase();
  const list = [...new Set(keys)];
  for (let i = 0; i < list.length; i += 50) {
    const chunk = list.slice(i, i + 50);
    const res = await api.asUser().requestJira(route`/rest/api/3/search/jql`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ jql: 'key in (' + chunk.join(',') + ')', fields: FIELDS, maxResults: 50 }),
    });
    if (res.status === 400) {
      // A key that doesn't exist makes the whole JQL fail: fall back to one by one.
      for (const k of chunk) {
        const r = await api.asUser().requestJira(route`/rest/api/3/issue/${k}?fields=${FIELDS.join(',')}`);
        if (r.ok) { const is = await r.json(); out[is.key] = normIssue(is, base); }
      }
      continue;
    }
    const j = await json(res, 'Jira search');
    for (const is of j.issues || []) out[is.key] = normIssue(is, base);
  }
  return out;
}

/** Each project's release names, so a page naming a renamed release is shown but not called serious. */
export async function releases(issues) {
  const out = {};
  for (const p of [...new Set(Object.keys(issues).map((k) => k.split('-')[0]))].slice(0, 6)) {
    try {
      const r = await api.asUser().requestJira(route`/rest/api/3/project/${p}/versions`);
      if (r.ok) out[p] = new Set((await r.json()).map((v) => vnorm(v.name)));
    } catch (e) { /* no release list: version rules fall back */ }
  }
  return out;
}

export async function getPage(pageId) {
  return json(await api.asUser().requestConfluence(route`/wiki/api/v2/pages/${pageId}?body-format=storage`), 'page read');
}

/** Run the full check for one page. */
export async function checkPage(pageId, opts = {}) {
  const page = await getPage(pageId);
  const storage = page.body?.storage?.value || '';
  const keys = opts.projectKeys || (await projectKeys());
  const claims = extractClaims(storage, { title: page.title, titleVersion: versionFromTitle(page.title), projectKeys: keys });
  const issues = await fetchIssues(claims.flatMap((c) => c.keys));
  const checked = check(claims, issues, undefined, { versions: await releases(issues) });
  const base = await siteBase();
  const names = await userNames(checked.filter((c) => c.kind === 'owner' && c.user).map((c) => c.value));
  const rows = checked.map((c) => ({
    id: c.id, keys: c.keys, kind: c.kind, source: c.source, label: c.label, context: c.context,
    result: c.kind === 'owner' && c.user ? { ...c.result, says: names[c.value] || 'a user mention' } : c.result,
    value: c.kind === 'owner' && c.user ? names[c.value] || 'a user mention' : c.value,
    fixable: fixable(c, c.result),
    issue: c.result.key ? pick(issues[c.result.key]) : c.keys[0] && issues[c.keys[0]] ? pick(issues[c.keys[0]]) : null,
  }));
  // bug-state sentences ("known bug", "being tracked in", "vote for") vs the work item, public or on this site
  try {
    const kb = await kbRows({ title: page.title, spaceKey: opts.spaceKey }, storage, keys, base);
    // one line read by both checkers ("Until ITS-7 is resolved, ...") is one finding: keep the bug-state row, which can note or rewrite it
    const norm = (s) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, 60);
    for (let i = rows.length - 1; i >= 0; i--) { const r = rows[i]; if (r.source === 'prose' && kb.some((k) => k.keys[0] === r.keys[0] && (norm(r.context).startsWith(norm(k.context).slice(0, 40)) || norm(k.context).startsWith(norm(r.context).slice(0, 40))))) rows.splice(i, 1); }
    rows.push(...kb);
  } catch (e) { /* public Jira unreachable: header checks still stand */ }
  const summary = {
    disagree: rows.filter((r) => r.result.verdict === 'disagree').length,
    serious: rows.filter((r) => r.result.verdict === 'disagree' && r.result.severity === 3).length,
    agree: rows.filter((r) => r.result.verdict === 'agree').length,
    unknown: rows.filter((r) => r.result.verdict === 'unknown').length,
  };
  return { pageId: page.id, title: page.title, version: page.version?.number, url: base ? base + '/wiki/pages/viewpage.action?pageId=' + page.id : null, checkedAt: new Date().toISOString(), summary, rows, _issues: opts.keepIssues ? issues : undefined };
}

/** Display names for user mentions (account ids), via Jira's bulk user API. */
async function userNames(ids) {
  const out = {};
  const list = [...new Set(ids)].slice(0, 50);
  if (!list.length) return out;
  try {
    const qs = list.map((id) => 'accountId=' + encodeURIComponent(id)).join('&');
    const r = await api.asUser().requestJira(assumeTrustedRoute('/rest/api/3/user/bulk?' + qs));
    if (r.ok) for (const u of (await r.json()).values || []) out[u.accountId] = u.displayName;
  } catch (e) { /* names are cosmetic */ }
  return out;
}

const pick = (i) => i && { key: i.key, url: i.url, summary: i.summary, status: i.status, category: i.category, resolution: i.resolution, fixVersions: i.fixVersions.map((v) => v.name), assignee: i.assignee?.name || null, due: i.due };

/** Rewrite one claim to Jira's value. Refuses if the page changed since the user looked at it. */
export async function fixClaim(pageId, claimId, expectVersion, mode = 'note', because = '') {
  const page = await getPage(pageId);
  if (expectVersion && page.version?.number !== expectVersion) {
    return { ok: false, reason: 'The page was edited since you checked it. Re-check and try again.' };
  }
  const storage = page.body.storage.value;
  const keys = await projectKeys();
  if (String(claimId).startsWith('kb:')) {
    const rows = await kbRows({ title: page.title }, storage, keys, await siteBase());
    const ids = String(claimId).split('|');
    const hit = rows.filter((r) => ids.includes(r.id));
    if (!hit.length) return { ok: false, reason: 'That sentence is no longer stale (or no longer on the page).' };
    return saveNotes(page, hit, mode === 'rewrite' ? 'rewrite' : 'note', because);
  }
  const claims = extractClaims(storage, { title: page.title, titleVersion: versionFromTitle(page.title), projectKeys: keys });
  const claim = claims.find((c) => c.id === claimId);
  if (!claim) return { ok: false, reason: 'That statement is no longer on the page.' };
  const issues = await fetchIssues(claim.keys);
  const [c] = check([claim], issues, undefined, { versions: await releases(issues) });
  const issue = issues[c.result.key || claim.keys[0]];
  const fx = applyFix(storage, claim, c.result, issue);
  if (!fx) return { ok: false, reason: c.result.verdict === 'disagree' ? 'This statement has no safe one-click fix. Edit the page.' : 'Page and Jira already agree.' };
  const res = await api.asUser().requestConfluence(route`/wiki/api/v2/pages/${pageId}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      id: String(pageId), status: 'current', title: page.title,
      body: { representation: 'storage', value: fx.storage },
      version: { number: page.version.number + 1, message: 'Driftcheck: ' + fx.summary + ' (matched to Jira)' },
    }),
  });
  if (res.status === 403) return { ok: false, reason: "You don't have permission to edit this page." };
  await json(res, 'page update');
  return { ok: true, summary: fx.summary, version: page.version.number + 1 };
}

/** Put fixed-in notes under the given KB rows (or rewrite the stale lines, mode "rewrite") and save the page once (one new version). */
async function saveNotes(page, rows, mode = 'note', because = '') {
  const { storage, applied, missed, covered } = applyNotes(page.body.storage.value, rows, mode);
  if (!applied.length && covered.length) return { ok: true, summary: 'already noted', version: page.version.number, added: 0, rewrote: 0, missed: missed.length };
  if (!applied.length) return { ok: false, reason: 'Could not find where to put the note. Edit the page.', missed: missed.length };
  const summary = noteSummary(applied);
  const res = await api.asUser().requestConfluence(route`/wiki/api/v2/pages/${page.id}`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ id: String(page.id), status: 'current', title: page.title, body: { representation: 'storage', value: storage }, version: { number: page.version.number + 1, message: ('Driftcheck: ' + summary + (because ? ' (' + because + ')' : '')).slice(0, 255) } }),
  });
  if (res.status === 403) return { ok: false, reason: "You don't have permission to edit this page." };
  await json(res, 'page update');
  return { ok: true, summary, version: page.version.number + 1, added: applied.length, rewrote: applied.filter((r) => r.how === 'rewrote').length, missed: missed.length };
}

/** Fix every one-click-fixable disagreement on a page, one by one (each is a separate version). */
export async function fixAll(pageId) {
  const done = [];
  for (let i = 0; i < 25; i++) {
    const r = await checkPage(pageId);
    const next = r.rows.find((x) => x.result.verdict === 'disagree' && x.fixable);
    if (!next) break;
    const f = await fixClaim(pageId, next.id, r.version);
    if (!f.ok) return { ok: done.length > 0, fixed: done, reason: f.reason };
    done.push(f.summary);
  }
  return { ok: true, fixed: done };
}

// ---------- "Fix a whole space": the frontend drives the loop, so no single call nears the Forge time limit ----------

/** Every current page id in a space (cursor pagination, capped), plus the Jira project keys the per-page checks reuse. */
export async function listSpacePages(spaceKey, cap = 500) {
  const sp = await json(await api.asUser().requestConfluence(route`/wiki/api/v2/spaces?keys=${spaceKey}`), 'space');
  const space = sp.results?.[0];
  if (!space) throw new Error('Space ' + spaceKey + ' not found');
  const pages = [];
  let cursor = null, more = false;
  for (;;) {
    const path = cursor ? route`/wiki/api/v2/spaces/${space.id}/pages?limit=250&status=current&cursor=${cursor}` : route`/wiki/api/v2/spaces/${space.id}/pages?limit=250&status=current`;
    const j = await json(await api.asUser().requestConfluence(path), 'page list');
    for (const p of j.results || []) pages.push({ id: String(p.id), title: p.title });
    cursor = nextCursor(j._links?.next);
    if (!cursor) break;
    if (pages.length >= cap) { more = true; break; }
  }
  if (pages.length > cap) more = true;
  return { spaceKey, spaceName: space.name, pages: pages.slice(0, cap), more, projectKeys: [...(await projectKeys())] };
}

/** Run the full page check (KB bug-state lines included) on a few pages; one result per page, errors per page. */
export async function sweepCheck(pageIds, keyList) {
  const keys = keyList ? new Set(keyList) : await projectKeys();
  const out = [];
  await pool(pageIds, 3, async (id) => {
    try { out.push(compactCheck(await checkPage(id, { projectKeys: keys }))); } catch (e) { out.push({ pageId: String(id), error: String(e.message || e).slice(0, 200) }); }
  });
  return { pages: out };
}

/** Add the fixed-in note for every KB bug-state finding checked on one page, in one new version. Skips a page edited since the check. */
export async function sweepFix(pageId, expectVersion, claimIds, keyList, mode = 'note') {
  const page = await getPage(pageId);
  if (expectVersion && page.version?.number !== expectVersion) return { ok: false, skipped: true, reason: 'changed since it was checked' };
  const keys = keyList ? new Set(keyList) : await projectKeys();
  const want = new Set(claimIds || []);
  const rows = (await kbRows({ title: page.title }, page.body.storage.value, keys, await siteBase())).filter((r) => r.result.verdict === 'disagree' && r.fixable && (!want.size || want.has(r.id)));
  if (!rows.length) return { ok: false, skipped: true, reason: 'no longer stale' };
  return saveNotes(page, rows, mode === 'rewrite' ? 'rewrite' : 'note');
}

/** CQL search for pages (ids only). */
export async function searchPages(cql, limit = 25) {
  const j = await json(await api.asUser().requestConfluence(route`/wiki/rest/api/search?cql=${cql}&limit=${limit}`), 'search');
  return (j.results || []).filter((r) => r.content?.id && r.content.type === 'page').map((r) => ({ id: r.content.id, title: r.content.title || r.title, lastModified: r.lastModified || null }));
}

/** Pages that mention a work item and say something about it that Jira contradicts. */
export async function docsForIssue(issueKey) {
  // Pages that embed the work item (Jira macro / smart link) show up as "mentioned in" remote links;
  // plain-text mentions come from search. Use both.
  const [linked, found] = await Promise.all([mentionedIn(issueKey), searchPages('type=page AND text ~ "' + issueKey + '"', 20).catch(() => [])]);
  const seen = new Set();
  const pages = [...linked, ...found].filter((p) => !seen.has(String(p.id)) && seen.add(String(p.id))).slice(0, 25);
  const keys = await projectKeys();
  const out = [];
  await pool(pages, 4, async (p) => {
    try {
      const r = await checkPage(p.id, { projectKeys: keys });
      const rows = r.rows.filter((x) => x.keys.includes(issueKey) && x.result.verdict !== 'unknown');
      if (rows.length) out.push({ pageId: r.pageId, title: r.title, url: r.url, version: r.version, rows });
    } catch (e) { /* page not readable by this user: skip */ }
  });
  return out.sort((a, b) => b.rows.filter((x) => x.result.verdict === 'disagree').length - a.rows.filter((x) => x.result.verdict === 'disagree').length);
}

/** Check a space's pages, most recently edited first, from position from, for as long as budgetMs allows in one Forge call;
 *  the result says how many pages were checked of how many and where the next call starts (coverage, next). */
export async function scanSpace(spaceKey, { from = 0, budgetMs = 14000, limit = Infinity } = {}) {
  const cql = 'type=page AND space="' + spaceKey.replace(/"/g, '') + '" ORDER BY lastmodified DESC';
  const keys = await projectKeys();
  const fetchBatch = async (start, size) => {
    const j = await json(await api.asUser().requestConfluence(route`/wiki/rest/api/search?cql=${cql}&limit=${size}&start=${start}`), 'search');
    const res = j.results || [];
    // every result counts toward the position (the next call's start), readable page or not
    return { pages: res.map((r) => ({ id: r.content?.type === 'page' ? r.content.id : null, title: r.content?.title || r.title })), total: typeof j.totalSize === 'number' ? j.totalSize : null };
  };
  const checkOne = async (p) => {
    if (!p.id) return null;
    try {
      const r = await checkPage(p.id, { projectKeys: keys });
      return r.rows.length ? { pageId: r.pageId, title: r.title, url: r.url, summary: r.summary, top: r.rows.filter((x) => x.result.verdict === 'disagree').slice(0, 3) } : null;
    } catch (e) { return null; /* skip unreadable */ }
  };
  const s = await scanPages({ fetchBatch, check: checkOne, from, budgetMs, limit });
  const out = s.results.sort((a, b) => b.summary.serious - a.summary.serious || b.summary.disagree - a.summary.disagree);
  return { spaceKey, from: s.from, scanned: s.checked, next: s.next, total: s.total, done: s.done, coverage: coverageLine(spaceKey, s), withClaims: out.length, pages: out };
}

/** Confluence pages Jira lists as "mentioned in" for a work item (same site only). */
async function mentionedIn(issueKey) {
  try {
    const r = await api.asUser().requestJira(route`/rest/api/3/issue/${issueKey}/remotelink`);
    if (!r.ok) return [];
    return (await r.json())
      .filter((l) => l.application?.type === 'com.atlassian.confluence' && /pageId=\d+/.test(l.globalId || ''))
      .map((l) => ({ id: l.globalId.match(/pageId=(\d+)/)[1], title: l.object?.title }));
  } catch (e) { return []; }
}

async function pool(items, n, fn) {
  const queue = [...items];
  await Promise.all(Array.from({ length: Math.min(n, queue.length) }, async () => { while (queue.length) await fn(queue.shift()); }));
}

/** One-line human summary used by the byline title and by Rovo. */
export function headline(summary) {
  if (!summary) return 'Check against Jira';
  if (summary.disagree) return summary.disagree + (summary.disagree === 1 ? ' statement disagrees' : ' statements disagree') + ' with Jira';
  if (summary.agree) return 'Matches Jira (' + summary.agree + ' checked)';
  return 'No Jira statements found';
}
