// Knowledge-base checks inside Forge: sentences that tell readers a bug is open / tracked / not fixed yet,
// checked against the work item on Jira. Keys from Atlassian's public Jira (JRASERVER-…, CONFSERVER-…)
// are read from jira.atlassian.com through the app's declared egress; keys from this site's own projects
// are read from this site's Jira as the signed-in user.
import api, { route, fetch } from '@forge/api';
import { fixedInNote } from '../../core/kb.js';
import { checkKb, PUBLIC_PROJECTS } from '../../core/kbcheck.js';

export { PUBLIC_PROJECTS };
const FIELDS = 'summary,status,resolution,fixVersions,versions,resolutiondate,issuetype';
const PUBLIC_JIRA = 'https://jira.atlassian.com';
const CAT = { done: 'done', indeterminate: 'indeterminate', new: 'new' };

/** Raw Jira issues (REST shape) for keys on jira.atlassian.com. */
export async function publicIssues(keys) {
  const out = {};
  const list = [...new Set(keys)];
  for (let i = 0; i < list.length; i += 50) {
    const chunk = list.slice(i, i + 50);
    try {
      const r = await fetch(PUBLIC_JIRA + '/rest/api/2/search?maxResults=50&fields=' + FIELDS + '&jql=' + encodeURIComponent('key in (' + chunk.join(',') + ')'), { headers: { Accept: 'application/json' } });
      if (r.ok) { for (const is of (await r.json()).issues || []) out[is.key] = { ...is, _url: PUBLIC_JIRA + '/browse/' + is.key }; continue; }
    } catch (e) { /* fall through to one by one */ }
    for (const k of chunk) {
      try { const r = await fetch(PUBLIC_JIRA + '/rest/api/2/issue/' + k + '?fields=' + FIELDS, { headers: { Accept: 'application/json' } }); if (r.ok) { const is = await r.json(); out[is.key] = { ...is, _url: PUBLIC_JIRA + '/browse/' + is.key }; } } catch (e) { /* unreachable: skip */ }
    }
  }
  return out;
}

/** Raw Jira issues for keys on this site's Jira, as the signed-in user. */
export async function siteIssues(keys, base) {
  const out = {};
  const list = [...new Set(keys)];
  // a few keys: read each work item directly (search can lag a just-made change by seconds)
  if (list.length <= 5) {
    await Promise.all(list.map(async (k) => {
      const res = await api.asUser().requestJira(route`/rest/api/3/issue/${k}?fields=${FIELDS}`, { headers: { Accept: 'application/json' } });
      if (res.ok) { const is = await res.json(); out[is.key] = { ...is, _url: base ? base + '/browse/' + is.key : null }; }
    }));
    return out;
  }
  for (let i = 0; i < list.length; i += 50) {
    const chunk = list.slice(i, i + 50);
    const res = await api.asUser().requestJira(route`/rest/api/3/search/jql`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ jql: 'key in (' + chunk.join(',') + ')', fields: FIELDS.split(','), maxResults: 50 }),
    });
    if (!res.ok) continue;
    for (const is of (await res.json()).issues || []) out[is.key] = { ...is, _url: base ? base + '/browse/' + is.key : null };
  }
  return out;
}

/** The confluence.atlassian.com space an imported article came from (its version lives in the space key). */
export function sourceSpace(storage) {
  const m = /confluence\.atlassian\.com\/(?:spaces|display)\/([A-Za-z0-9]+)\//.exec(storage || '');
  return m ? m[1] : null;
}

const hash = (s) => { let x = 5381; for (const c of s) x = ((x * 33) ^ c.charCodeAt(0)) >>> 0; return x.toString(36); };

/** Bug-state findings for one page, shaped as report rows. */
export async function kbRows(page, storage, siteKeys, base) {
  const isPub = (k) => PUBLIC_PROJECTS.includes(k.split('-')[0]) && !siteKeys.has(k.split('-')[0]);
  const getTickets = async (keys) => {
    const pub = keys.filter(isPub), own = keys.filter((k) => !isPub(k));
    const [a, b] = await Promise.all([pub.length ? publicIssues(pub) : {}, own.length ? siteIssues(own, base) : {}]);
    return { ...a, ...b };
  };
  const { findings, agree, tickets } = await checkKb({ storage, title: page.title, space: sourceSpace(storage) || page.spaceKey || null, projects: [...PUBLIC_PROJECTS, ...siteKeys], getTickets });
  const issueOf = (t, key) => t ? { key: t.key, url: t._url, summary: t.fields.summary, status: t.fields.status?.name, category: CAT[t.fields.status?.statusCategory?.key] || 'done', resolution: t.fields.resolution?.name || null, fixVersions: (t.fields.fixVersions || []).map((v) => v.name), public: isPub(key) } : null;
  const rows = [];
  for (const { unit: u, f } of findings) {
    rows.push({
      id: 'kb:' + f.key + ':' + hash(u.sentence), keys: [f.key], kind: 'bug state', source: 'prose', label: 'Bug state', kb: true,
      context: u.sentence, value: f.says,
      result: { verdict: 'disagree', severity: f.severity, key: f.key, says: f.says, jira: f.jira, why: f.why, applies: f.applies, kind: f.kind, note: fixedInNote(f) },
      fixable: true, issue: issueOf(tickets[f.key], f.key), pageVersion: f.pageVersion,
    });
  }
  // a bug-state sentence Jira does not contradict (still open, or the page already names the fix): shown as checked
  for (const { unit: u, key: k } of agree) {
    const t = tickets[k];
    rows.push({ id: 'kb:' + k + ':' + hash(u.sentence), keys: [k], kind: 'bug state', source: 'prose', label: 'Bug state', kb: true, context: u.sentence, value: 'cites ' + k,
      result: { verdict: 'agree', key: k, says: 'cites ' + k, jira: (t.fields.status?.name || '') + (t.fields.resolution ? ' (' + t.fields.resolution.name + ')' : '') }, fixable: false, issue: issueOf(t, k) });
  }
  const seen = new Set();
  return rows.filter((r) => !seen.has(r.id) && seen.add(r.id));
}

/** Add the fixed-in note for each row, one after another, on one storage string. */
export function applyNotes(storage, rows) {
  let s = storage;
  const applied = [], missed = [];
  for (const r of rows) { const n = addNote(s, r); if (n) { s = n; applied.push(r); } else missed.push(r); }
  return { storage: s, applied, missed };
}

/** Page version message for the notes added in one save (same wording as the single note). */
export function noteSummary(rows) {
  if (rows.length === 1) return 'added a fixed-in note for ' + rows[0].keys[0] + ' (Jira: ' + rows[0].result.jira + ')';
  const s = 'added ' + rows.length + ' fixed-in notes: ' + rows.map((r) => r.keys[0] + ' (Jira: ' + r.result.jira + ')').join('; ');
  return s.length > 230 ? s.slice(0, 227) + '...' : s;
}

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Insert a dated "fixed in" note right after the block that holds the stale sentence. */
export function addNote(storage, row) {
  const key = row.keys[0];
  const words = row.context.replace(/\s+/g, ' ').split(' ').filter((w) => w.length > 3 && !w.includes(key)).slice(0, 4);
  // find the occurrence of the key whose surrounding block contains the sentence's words
  let at = -1, from = 0;
  for (;;) {
    const i = storage.indexOf(key, from); if (i < 0) break;
    const blockStart = Math.max(storage.lastIndexOf('<p', i), storage.lastIndexOf('<li', i), storage.lastIndexOf('<td', i));
    const close = /<\/(p|li|td)>/g; close.lastIndex = i; const m = close.exec(storage);
    const block = storage.slice(blockStart, m ? m.index : i + 200).replace(/<[^>]+>/g, ' ');
    if (words.every((w) => block.includes(w)) || at < 0) at = i;
    if (words.every((w) => block.includes(w))) break;
    from = i + key.length;
  }
  if (at < 0) return null;
  const close = /<\/(p|li|td)>/g; close.lastIndex = at; const m = close.exec(storage);
  if (!m) return null;
  const note = row.result.note;
  if (m[1] === 'p' && !/<(li|td)\b[^>]*>(?:(?!<\/(li|td)>)[\s\S])*$/.test(storage.slice(0, at))) {
    const panel = '<ac:structured-macro ac:name="info" ac:schema-version="1"><ac:rich-text-body><p>' + esc(note) + '</p></ac:rich-text-body></ac:structured-macro>';
    return storage.slice(0, m.index + m[0].length) + panel + storage.slice(m.index + m[0].length);
  }
  return storage.slice(0, m.index) + ' <em>' + esc(note) + '</em>' + storage.slice(m.index);
}

// ---------- importer: real Atlassian KB articles into a space on this site ----------
const KEEP = new Set(['info', 'note', 'tip', 'warning', 'panel', 'code', 'noformat', 'expand', 'status', 'toc']);
export function sanitize(storage) {
  let s = storage || '';
  s = s.replace(/<ac:structured-macro[^>]*ac:name="jira"[^>]*>[\s\S]*?<\/ac:structured-macro>/gi, (m) => {
    const k = /<ac:parameter ac:name="key">([^<]+)<\/ac:parameter>/i.exec(m); return k ? '<a href="' + PUBLIC_JIRA + '/browse/' + k[1].trim() + '">' + k[1].trim() + '</a>' : '';
  });
  s = s.replace(/<ac:image[\s\S]*?<\/ac:image>/gi, '');
  s = s.replace(/<ac:link>[\s\S]*?<\/ac:link>/gi, (m) => { const t = /<ac:(?:plain-text-)?link-body>([\s\S]*?)<\/ac:(?:plain-text-)?link-body>/.exec(m); return t ? t[1].replace(/<!\[CDATA\[|\]\]>/g, '') : ''; });
  // unknown macros: keep their body text, drop the macro
  for (let i = 0; i < 5; i++) {
    s = s.replace(/<ac:structured-macro[^>]*ac:name="([^"]+)"[^>]*>((?:(?!<ac:structured-macro)[\s\S])*?)<\/ac:structured-macro>/gi, (m, name, body) => {
      if (KEEP.has(name.toLowerCase())) return m.replace('<ac:structured-macro', '<ac:structured-macro-keep').replace(/<\/ac:structured-macro>$/, '</ac:structured-macro-keep>');
      const rb = /<ac:rich-text-body>([\s\S]*)<\/ac:rich-text-body>/.exec(body); return rb ? rb[1] : '';
    });
  }
  s = s.replace(/<ac:structured-macro-keep/g, '<ac:structured-macro').replace(/<\/ac:structured-macro-keep>/g, '</ac:structured-macro>');
  s = s.replace(/<ri:[^>]*\/>/g, '');
  return s;
}

export function flatten(s) {
  let out = s.replace(/<ac:plain-text-body><!\[CDATA\[([\s\S]*?)\]\]><\/ac:plain-text-body>/g, (m, t) => '<pre>' + esc(t) + '</pre>');
  for (let i = 0; i < 5; i++) out = out.replace(/<ac:structured-macro[^>]*>((?:(?!<ac:structured-macro)[\s\S])*?)<\/ac:structured-macro>/g, (m, body) => { const rb = /<ac:rich-text-body>([\s\S]*)<\/ac:rich-text-body>/.exec(body); const pre = /<pre>[\s\S]*<\/pre>/.exec(body); return rb ? rb[1] : pre ? pre[0] : ''; });
  return out.replace(/<ac:parameter[^>]*>[\s\S]*?<\/ac:parameter>/g, '').replace(/<\/?ac:[^>]*>/g, '').replace(/<\/?ri:[^>]*>/g, '');
}

/** The source banner and title for one article read from confluence.atlassian.com's REST API (pure; shared with the local verifier). */
export function importedArticle(p) {
  const src = 'https://confluence.atlassian.com' + p._links.webui;
  const srcSpace = /\/spaces\/([^/]+)\//.test(src) ? src : 'https://confluence.atlassian.com/spaces/' + p.space.key + '/pages/' + p.id;
  const live = /https:\/\/support\.atlassian\.com\/[^"<\s]+/.exec(p.body.storage.value || '');
  const liveNote = live ? '<p>Atlassian has since moved this article to <a href="' + esc(live[0]) + '">support.atlassian.com</a>; check the live copy there.</p>' : '';
  const head = '<ac:structured-macro ac:name="note" ac:schema-version="1"><ac:rich-text-body><p>Imported from Atlassian\'s public docs: <a href="' + esc(srcSpace) + '">' + esc(p.title) + '</a> (space ' + esc(p.space.key) + ', last edited ' + esc((p.version?.when || '').slice(0, 10)) + '). The work items it cites live on <a href="' + PUBLIC_JIRA + '">jira.atlassian.com</a>.</p>' + liveNote + '</ac:rich-text-body></ac:structured-macro>';
  return { head, title: p.title.slice(0, 230), body: head + sanitize(p.body.storage.value), flatBody: head + flatten(sanitize(p.body.storage.value)) };
}

/** Copies Atlassian public KB/doc articles (by page id on confluence.atlassian.com) into a space, each with its source link. */
export async function importArticles({ spaceKey, ids }) {
  const conf = (path, method = 'GET', body) => api.asUser().requestConfluence(path, { method, headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const sp = await (await conf(route`/wiki/api/v2/spaces?keys=${spaceKey}`)).json();
  const spaceId = sp.results?.[0]?.id;
  if (!spaceId) throw new Error('Space ' + spaceKey + ' not found');
  const parentTitle = 'Atlassian KB articles (imported by Driftcheck)';
  let parent = (await (await conf(route`/wiki/api/v2/pages?space-id=${spaceId}&title=${parentTitle}`)).json()).results?.[0];
  if (!parent) {
    const body = '<p>Real, public articles from Atlassian\'s documentation and knowledge base (confluence.atlassian.com), copied here with their source links so Driftcheck can check them against Atlassian\'s public Jira (jira.atlassian.com). Content: Atlassian, used under its documentation licence with attribution. Delete these pages any time.</p>';
    const r = await conf(route`/wiki/api/v2/pages`, 'POST', { spaceId, status: 'current', title: parentTitle, body: { representation: 'storage', value: body } });
    if (!r.ok) throw new Error('create parent page: ' + r.status + ' ' + (await r.text()).slice(0, 200));
    parent = await r.json();
  }
  const made = [];
  for (const id of ids.slice(0, 12)) {
    const r = await fetch('https://confluence.atlassian.com/rest/api/content/' + encodeURIComponent(id) + '?expand=body.storage,space,version', { headers: { Accept: 'application/json' } });
    if (!r.ok) { made.push({ id, error: 'source ' + r.status }); continue; }
    const p = await r.json();
    const art = importedArticle(p);
    const title = art.title;
    const exists = (await (await conf(route`/wiki/api/v2/pages?space-id=${spaceId}&title=${title}`)).json()).results?.[0];
    if (exists) { made.push({ id, pageId: exists.id, title, existed: true }); continue; }
    let c = await conf(route`/wiki/api/v2/pages`, 'POST', { spaceId, parentId: parent.id, status: 'current', title, body: { representation: 'storage', value: art.body } });
    // some macros (code blocks with odd parameters) are refused by the cloud editor: retry with every macro flattened to its text
    if (c.status === 400) c = await conf(route`/wiki/api/v2/pages`, 'POST', { spaceId, parentId: parent.id, status: 'current', title, body: { representation: 'storage', value: art.flatBody } });
    if (!c.ok) { made.push({ id, title, error: 'create ' + c.status + ' ' + (await c.text()).slice(0, 160) }); continue; }
    const np = await c.json();
    made.push({ id, pageId: np.id, title });
  }
  return { parentId: parent.id, pages: made };
}
