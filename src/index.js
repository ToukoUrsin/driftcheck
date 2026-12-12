// Entry points referenced from manifest.yml.
import Resolver from '@forge/resolver';
import api, { route } from '@forge/api';
import { checkPage, fixClaim, fixAll, docsForIssue, scanSpace, headline, listSpacePages, sweepCheck, sweepFix } from './lib/service.js';
import { seedDemo } from './lib/seed.js';
import { importArticles } from './lib/kbservice.js';
import { SAMPLE_ARTICLES, ARTICLE_SETS } from './lib/articles.js';
import kvs from '@forge/kvs';
import { checkRequest, addComment, MARK } from './lib/support.js';
import { seedSupport, seedKnownError } from './lib/seedsupport.js';
import { articleLinks, adfText } from '../core/support.js';

const resolver = new Resolver();
const errOut = (e) => ({ error: String(e.message || e).slice(0, 300) });

resolver.define('checkPage', async ({ payload, context }) => {
  try { return await checkPage(payload?.pageId || context.extension?.content?.id); } catch (e) { return errOut(e); }
});
resolver.define('fixClaim', async ({ payload }) => {
  try { return await fixClaim(payload.pageId, payload.claimId, payload.version, payload.mode); } catch (e) { return errOut(e); }
});
resolver.define('fixAll', async ({ payload }) => {
  try { return await fixAll(payload.pageId); } catch (e) { return errOut(e); }
});
resolver.define('docsForIssue', async ({ payload, context }) => {
  try { return { pages: await docsForIssue(payload?.issueKey || context.extension?.issue?.key) }; } catch (e) { return errOut(e); }
});
// the work item's state, for the panel to notice a transition without a page reload (one Jira read)
resolver.define('issueState', async ({ payload, context }) => {
  try {
    const key = payload?.issueKey || context.extension?.issue?.key;
    const res = await api.asUser().requestJira(route`/rest/api/3/issue/${key}?fields=status,resolution,fixVersions`, { headers: { Accept: 'application/json' } });
    if (!res.ok) return { error: 'Jira ' + res.status };
    const f = (await res.json()).fields;
    return { state: [f.status?.name, f.resolution?.name, (f.fixVersions || []).map((v) => v.name).join(',')].join('|') };
  } catch (e) { return errOut(e); }
});
resolver.define('scanSpace', async ({ payload }) => {
  try { return await scanSpace(payload.spaceKey, { from: payload.from | 0 }); } catch (e) { return errOut(e); }
});
resolver.define('pickers', async () => {
  try {
    const [sp, pj] = await Promise.all([
      api.asUser().requestConfluence(route`/wiki/api/v2/spaces?limit=100&type=global`).then((r) => r.json()),
      api.asUser().requestJira(route`/rest/api/3/project/search?maxResults=100`).then((r) => r.json()),
    ]);
    return {
      spaces: (sp.results || []).map((s) => ({ key: s.key, name: s.name })),
      projects: (pj.values || []).map((p) => ({ key: p.key, name: p.name, style: p.style, type: p.projectTypeKey })),
    };
  } catch (e) { return errOut(e); }
});
resolver.define('seedDemo', async ({ payload, context }) => {
  try { return await seedDemo({ projectKey: payload.projectKey, spaceKey: payload.spaceKey, accountId: context.accountId }); } catch (e) { return errOut(e); }
});
resolver.define('importArticles', async ({ payload }) => {
  try {
    // a named set (e.g. "wall": 40 articles) is imported in client-driven batches: { set, from, count }
    if (payload.set && ARTICLE_SETS[payload.set]) {
      const all = ARTICLE_SETS[payload.set], from = Math.max(0, payload.from | 0), count = Math.min(6, Math.max(1, payload.count | 0 || 4));
      return { ...(await importArticles({ spaceKey: payload.spaceKey, ids: all.slice(from, from + count) })), total: all.length, from };
    }
    return await importArticles({ spaceKey: payload.spaceKey, ids: (payload.ids && payload.ids.length ? payload.ids : SAMPLE_ARTICLES).map(String) });
  } catch (e) { return errOut(e); }
});
// "Fix a whole space": list every page, then the frontend checks (and later notes) them one call at a time
resolver.define('listSpacePages', async ({ payload }) => {
  try { return await listSpacePages(String(payload.spaceKey || ''), 500); } catch (e) { return errOut(e); }
});
resolver.define('sweepCheck', async ({ payload }) => {
  try { return await sweepCheck((payload.pageIds || []).slice(0, 3).map(String), Array.isArray(payload.projectKeys) ? payload.projectKeys : null); } catch (e) { return errOut(e); }
});
resolver.define('sweepFix', async ({ payload }) => {
  try { return await sweepFix(String(payload.pageId), payload.version, payload.claimIds, Array.isArray(payload.projectKeys) ? payload.projectKeys : null, payload.mode); } catch (e) { return errOut(e); }
});
resolver.define('recentlyResolved', async () => {
  try { return { items: ((await kvs.get('resolved')) || []).slice(0, 20) }; } catch (e) { return errOut(e); }
});
// ---- support requests: KB articles linked on the request, checked for this customer ----
const cacheKey = (k) => 'req:' + String(k).replace(/[^A-Za-z0-9_-]/g, '');
const remember = async (key, r) => { try { await kvs.set(cacheKey(key), { stale: r.stale, articles: r.articles.length, at: r.checkedAt }); } catch (e) { /* cache only */ } };
resolver.define('checkRequest', async ({ payload, context }) => {
  try { const key = payload?.issueKey || context.extension?.issue?.key; const r = await checkRequest(key, { version: payload?.version || null }); await remember(key, r); return r; } catch (e) { return errOut(e); }
});
resolver.define('sendReply', async ({ payload, context }) => {
  try {
    const key = payload?.issueKey || context.extension?.issue?.key;
    const text = String(payload?.text || '').trim().slice(0, 4000);
    if (!text) return { ok: false, reason: 'The reply is empty.' };
    return await addComment(key, text, !!payload.public);
  } catch (e) { return errOut(e); }
});
resolver.define('fixRequestArticle', async ({ payload, context }) => {
  try {
    const key = payload?.issueKey || context.extension?.issue?.key;
    return await fixClaim(payload.pageId, payload.claimId, payload.version, payload.mode, 'found on request ' + key);
  } catch (e) { return errOut(e); }
});
resolver.define('seedKnownError', async ({ payload }) => {
  try { return await seedKnownError({ projectKey: payload.projectKey, spaceKey: payload.spaceKey }); } catch (e) { return errOut(e); }
});
resolver.define('seedSupport', async ({ payload, context }) => {
  try { return await seedSupport({ projectKey: payload.projectKey, spaceKey: payload.spaceKey, accountId: context.accountId }); } catch (e) { return errOut(e); }
});
export const handler = resolver.getDefinitions();

// Request sidebar status: "1 stale article" without opening the panel (cached from the last check, else checked now).
export async function requestContextProps(payload) {
  const key = payload?.extension?.issue?.key;
  try {
    let c = key ? await kvs.get(cacheKey(key)) : null;
    if (!c && key) { const r = await checkRequest(key, { asApp: true }); c = { stale: r.stale, articles: r.articles.length }; await kvs.set(cacheKey(key), { ...c, at: r.checkedAt }); }
    if (!c || !c.articles) return { status: { type: 'lozenge', value: { label: 'No KB links', type: 'default' } } };
    return { status: { type: 'lozenge', value: c.stale ? { label: c.stale + ' stale', type: 'removed' } : { label: 'KB links OK', type: 'success' } } };
  } catch (e) { return { status: { type: 'lozenge', value: { label: 'KB check', type: 'default' } } }; }
}

// A comment (reply to the customer, or internal) linked a KB article: check it, and if a line in it is stale for this
// customer leave one internal note (once per article line per request). Driftcheck's own comments are skipped.
export async function onCommented(event) {
  try {
    const key = event?.issue?.key;
    const c = event?.comment || {};
    if (!key || c.author?.accountType === 'app') return;
    const body = JSON.stringify(c.body || '');
    if (body.includes(MARK) || !/(atlassian\.net\/wiki\/|confluence\.atlassian\.com|support\.atlassian\.com)/.test(body)) return;
    const r = await checkRequest(key, { asApp: true });
    await kvs.set(cacheKey(key), { stale: r.stale, articles: r.articles.length, at: r.checkedAt });
    const done = (await kvs.get(cacheKey(key) + ':noted')) || [];
    // only the articles this comment links: an article already handled earlier on the request gets no second note
    const inThis = articleLinks(adfText(c.body)).map((a) => a.pageId || a.url);
    const linked = (x) => inThis.some((k) => k === x.pageId || k === x.link || (!!x.url && (String(x.url).startsWith(k) || String(k).startsWith(x.url))));
    for (const a of r.articles.filter(linked)) for (const s of a.stale) {
      if (done.includes(s.id)) continue;
      const res = await addComment(key, s.note, false, true);
      if (res.ok) done.push(s.id);
    }
    await kvs.set(cacheKey(key) + ':noted', done.slice(-100));
  } catch (e) { console.log('driftcheck onCommented', String(e.message || e).slice(0, 200)); }
}

// Jira trigger: a work item was resolved. Remember it, so the KB owner sees which articles citing it to re-check.
export async function onIssueUpdated(event) {
  try {
    const items = event?.changelog?.items || [];
    const res = items.find((i) => i.field === 'resolution' && i.to);
    if (!res) return;
    const is = event.issue || {};
    const list = (await kvs.get('resolved')) || [];
    list.unshift({ key: is.key, summary: is.fields?.summary || '', resolution: res.toString || 'Resolved', fixVersions: (is.fields?.fixVersions || []).map((v) => v.name), at: new Date().toISOString() });
    await kvs.set('resolved', list.slice(0, 50));
  } catch (e) { /* best effort */ }
}

// Byline title: "2 statements disagree with Jira" right under the page title.
export async function bylineProps(payload) {
  try {
    const id = payload?.extension?.content?.id || payload?.content?.id || payload?.contentId;
    if (!id) return { title: 'Check against Jira' };
    const r = await checkPage(id);
    return { title: headline(r.summary), tooltip: 'Driftcheck compares what this page says about Jira work with what Jira says now' };
  } catch (e) {
    return { title: 'Check against Jira' };
  }
}

// ---- Rovo actions (also exposed as MCP tools) ----
const pageIdFrom = (s) => { const m = /pages\/(\d+)|pageId=(\d+)|^(\d+)$/.exec(String(s || '').trim()); return m ? m[1] || m[2] || m[3] : null; };
const compactRow = (r) => ({
  workItem: r.result.key || r.keys.join(', '), claim: r.kind, pageSays: r.result.says ?? r.value, ...(r.result.articleSays ? { whatThePageClaims: 'The page ' + r.result.articleSays + '.' } : {}), jiraSays: r.result.jira || null,
  verdict: r.result.verdict, severity: r.result.severity || null, quote: r.context, oneClickFix: r.fixable,
});

export async function actionCheckPage(payload) {
  const id = pageIdFrom(payload.page) || payload.context?.confluence?.contentId;
  if (!id) return 'Tell me which Confluence page to check (a link or page id).';
  try {
    const r = await checkPage(id);
    return JSON.stringify({ page: r.title, url: r.url, headline: headline(r.summary), summary: r.summary, statements: r.rows.filter((x) => x.result.verdict !== 'unknown').slice(0, 30).map(compactRow) });
  } catch (e) { return 'Could not check that page: ' + e.message; }
}

export async function actionIssueDocs(payload) {
  const key = String(payload.issueKey || payload.context?.jira?.issueKey || '').trim().toUpperCase();
  if (!/^[A-Z][A-Z0-9_]+-\d+$/.test(key)) return 'Tell me which Jira work item (e.g. ABC-123).';
  try {
    const pages = await docsForIssue(key);
    return JSON.stringify({ workItem: key, pages: pages.map((p) => ({ page: p.title, url: p.url, statements: p.rows.map(compactRow) })) });
  } catch (e) { return 'Could not search pages: ' + e.message; }
}

export async function actionRequestArticles(payload) {
  const key = String(payload.issueKey || payload.context?.jira?.issueKey || '').trim().toUpperCase();
  if (!/^[A-Z][A-Z0-9_]+-\d+$/.test(key)) return 'Tell me which request (e.g. HELP-12).';
  try {
    const r = await checkRequest(key, { version: payload.version || null });
    return JSON.stringify({ request: key, customerRuns: r.customerVersion?.label || 'unknown (not stated on the request)', articles: r.articles.map((a) => ({ article: a.title, url: a.url, error: a.error, staleLines: a.stale.map((s) => ({ workItem: s.result.key, articleSays: s.quotes || [s.quote || s.context], staleWords: s.result.says, ...(s.result.articleSays ? { whatTheArticleClaims: 'The article ' + s.result.articleSays + '.' } : {}), jiraSays: s.result.jira, forThisCustomer: s.customer.line, suggestedReply: s.reply, canFixArticle: a.editable })), otherCitedWorkItems: (a.cited || []).map((c) => ({ workItem: c.key, jiraSays: c.jira, forThisCustomer: c.customer.line, customerStatus: c.customer.status })), linesThatAgree: a.checked })) });
  } catch (e) { return 'Could not check that request: ' + e.message; }
}

export async function actionScanSpace(payload) {
  const key = String(payload.spaceKey || '').trim();
  if (!key) return 'Tell me which Confluence space key to scan.';
  try {
    const r = await scanSpace(key, { from: Math.max(0, parseInt(payload.startAt, 10) || 0) });
    // coverage first: how many pages this call checked of how many, and the startAt that continues the scan
    return JSON.stringify({ space: key, coverage: r.coverage, pagesChecked: r.scanned, firstPage: r.from + 1, lastPage: r.next, pagesInSpace: r.total, wholeSpaceChecked: r.done && r.from === 0, nextStartAt: r.done ? null : r.next, pagesWithDisagreements: r.pages.filter((p) => p.summary.disagree).length, pages: r.pages.slice(0, 15).map((p) => ({ page: p.title, url: p.url, disagree: p.summary.disagree, serious: p.summary.serious, examples: p.top.map(compactRow) })) });
  } catch (e) { return 'Could not scan that space: ' + e.message; }
}
