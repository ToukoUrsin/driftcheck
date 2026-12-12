// Knowledge-base checks inside Forge: sentences that tell readers a bug is open / tracked / not fixed yet,
// checked against the work item on Jira. Keys from Atlassian's public Jira (JRASERVER-…, CONFSERVER-…)
// are read from jira.atlassian.com through the app's declared egress; keys from this site's own projects
// are read from this site's Jira as the signed-in user.
import api, { route, fetch } from '@forge/api';
import { fixedInNote, ticketState, claimPhrase } from '../../core/kb.js';
import { checkKb, PUBLIC_PROJECTS } from '../../core/kbcheck.js';

export { PUBLIC_PROJECTS };
const FIELDS = 'summary,status,resolution,fixVersions,versions,resolutiondate,issuetype';
const PUBLIC_JIRA = 'https://jira.atlassian.com';
const CAT = { done: 'done', indeterminate: 'indeterminate', new: 'new' };
// anonymous jira.atlassian.com calls answer in the caller's Accept-Language (or a server default): ask for English names
const PUB_HEADERS = { Accept: 'application/json', 'Accept-Language': 'en' };

/** Raw Jira issues (REST shape) for keys on jira.atlassian.com. */
export async function publicIssues(keys) {
  const out = {};
  const list = [...new Set(keys)];
  for (let i = 0; i < list.length; i += 50) {
    const chunk = list.slice(i, i + 50);
    try {
      const r = await fetch(PUBLIC_JIRA + '/rest/api/2/search?maxResults=50&fields=' + FIELDS + '&jql=' + encodeURIComponent('key in (' + chunk.join(',') + ')'), { headers: PUB_HEADERS });
      if (r.ok) { for (const is of (await r.json()).issues || []) out[is.key] = { ...is, _url: PUBLIC_JIRA + '/browse/' + is.key }; continue; }
    } catch (e) { /* fall through to one by one */ }
    for (const k of chunk) {
      try { const r = await fetch(PUBLIC_JIRA + '/rest/api/2/issue/' + k + '?fields=' + FIELDS, { headers: PUB_HEADERS }); if (r.ok) { const is = await r.json(); out[is.key] = { ...is, _url: PUBLIC_JIRA + '/browse/' + is.key }; } } catch (e) { /* unreachable: skip */ }
    }
  }
  return out;
}

/** Raw Jira issues for keys on this site's Jira, as the signed-in user. */
export async function siteIssues(keys, base, asApp = false) {
  const req = () => (asApp ? api.asApp() : api.asUser());
  const out = {};
  const list = [...new Set(keys)];
  // a few keys: read each work item directly (search can lag a just-made change by seconds)
  if (list.length <= 5) {
    await Promise.all(list.map(async (k) => {
      const res = await req().requestJira(route`/rest/api/3/issue/${k}?fields=${FIELDS}`, { headers: { Accept: 'application/json' } });
      if (res.ok) { const is = await res.json(); out[is.key] = { ...is, _url: base ? base + '/browse/' + is.key : null }; }
    }));
    return out;
  }
  for (let i = 0; i < list.length; i += 50) {
    const chunk = list.slice(i, i + 50);
    const res = await req().requestJira(route`/rest/api/3/search/jql`, {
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
export async function kbRows(page, storage, siteKeys, base, opts = {}) {
  const isPub = (k) => PUBLIC_PROJECTS.includes(k.split('-')[0]) && !siteKeys.has(k.split('-')[0]);
  const getTickets = async (keys) => {
    const pub = keys.filter(isPub), own = keys.filter((k) => !isPub(k));
    const [a, b] = await Promise.all([pub.length ? publicIssues(pub) : {}, own.length ? siteIssues(own, base, !!opts.asApp) : {}]);
    return { ...a, ...b };
  };
  const { findings, agree, tickets } = await checkKb({ storage, title: page.title, space: page.sourceSpace || sourceSpace(storage) || page.spaceKey || null, projects: [...PUBLIC_PROJECTS, ...siteKeys], getTickets });
  // state and resolution from ticketState: resolution id / status category first, so a localized name doesn't change the verdict
  const issueOf = (t, key) => { if (!t) return null; const st = ticketState(t); return { key: t.key, url: t._url, summary: t.fields.summary, status: t.fields.status?.name, category: CAT[t.fields.status?.statusCategory?.key] || 'done', state: st.state, resolution: st.resolution, fixVersions: (t.fields.fixVersions || []).map((v) => v.name), public: isPub(key) }; };
  const rows = [];
  for (const { unit: u, f } of findings) {
    rows.push({
      id: 'kb:' + f.key + ':' + hash(u.sentence), keys: [f.key], kind: 'bug state', source: 'prose', label: 'Bug state', kb: true,
      context: u.sentence, before: (u.prev || '').slice(-240), value: f.says,
      result: { verdict: 'disagree', severity: f.severity, key: f.key, says: f.says, claim: f.claim, listed: f.listed, articleSays: f.claim ? claimPhrase(f.key, f.claim, f.says, f.kind === 'says-tracked-but-closed-unfixed') : null, jira: f.jira, why: f.why, applies: f.applies, kind: f.kind, note: fixedInNote(f) },
      fixable: true, issue: issueOf(tickets[f.key], f.key), pageVersion: f.pageVersion,
    });
  }
  // a bug-state sentence Jira does not contradict (still open, or the page already names the fix): shown as checked
  for (const { unit: u, key: k } of agree) {
    const t = tickets[k];
    rows.push({ id: 'kb:' + k + ':' + hash(u.sentence), keys: [k], kind: 'bug state', source: 'prose', label: 'Bug state', kb: true, context: u.sentence, value: 'cites ' + k,
      result: { verdict: 'agree', key: k, says: 'cites ' + k, jira: (t.fields.status?.name || '') + (t.fields.resolution ? ' (' + ticketState(t).resolution + ')' : '') }, fixable: false, issue: issueOf(t, k) });
  }
  const seen = new Set();
  const out = rows.filter((r) => !seen.has(r.id) && seen.add(r.id));
  // every work item the page cites, read from Jira (also the ones no line calls open: a support agent still needs to know
  // whether this customer's release has the fix after the article was corrected)
  out.tickets = Object.entries(tickets || {}).map(([k, t]) => issueOf(t, k)).filter(Boolean);
  return out;
}

/** Add the fixed-in note (mode "note") or rewrite the stale line (mode "rewrite", falling back to a note where the line can't be
 * rewritten safely) for each row, one after another, on one storage string. */
export function applyNotes(storage, rows, mode = 'note') {
  let s = storage;
  const applied = [], missed = [], covered = [], notedKeys = new Set();
  // the line that holds the stale words goes first, so the note sits under the sentence it strikes, not under a list bullet
  const holds = (r) => { const cue = String(r.result?.says || '').toLowerCase(); return !!cue && String(r.context || '').toLowerCase().includes(cue); };
  const order = [...rows].sort((a, b) => Number(holds(b)) - Number(holds(a)));
  for (const r of order) {
    const w = mode === 'rewrite' ? rewriteLine(s, r) : null;
    if (w) { s = w; applied.push({ ...r, how: 'rewrote' }); notedKeys.add(r.keys[0]); continue; }
    // a second stale line about the same bug gets its own note only when it is struck (the note explains the strike); a line that
    // only lists the bug (a link title, a bullet) is covered by the note already on the page
    if (notedKeys.has(r.keys[0]) && !strikeSentence(s, r)) { covered.push(r); continue; }
    const struck = !!strikeSentence(s, r);
    const n = addNote(s, r); if (n) { s = n; applied.push({ ...r, how: struck ? 'struck' : 'noted' }); notedKeys.add(r.keys[0]); } else missed.push(r);
  }
  return { storage: s, applied, missed, covered };
}

/** The stale line rewritten to what Jira says now (plain text), or null for kinds with no safe rewrite. */
export function correctedLine(row) {
  const r = row.result || {}, key = r.key || row.keys[0], jira = String(r.jira || '');
  if (r.kind === 'says-open-but-fixed') {
    const what = /^(fixed|resolved)\b/i.test(jira) ? jira : 'closed as ' + jira;
    return key + ' was ' + what + '.' + (r.applies ? ' ' + r.applies : '');
  }
  if (r.kind === 'says-tracked-but-closed-unfixed') return key + ' was ' + jira + '; no fix is planned under it' + (/obsolete/i.test(jira) ? '.' : ', so the problem it describes can still occur.');
  return null;
}

const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const CHAR = { '&': '(?:&amp;|&)', "'": "(?:'|&#39;|&#x27;|&rsquo;|’|&apos;)", '’': "(?:’|&rsquo;|'|&#39;)", '"': '(?:"|&quot;|“|”|&ldquo;|&rdquo;|&#34;)', '“': '(?:“|&ldquo;|")', '”': '(?:”|&rdquo;|")', '<': '&lt;', '>': '&gt;', ' ': '(?:\\s|&nbsp;|&#160;)' };
const GAP = '(?:\\s|&nbsp;|&#160;|<[^>]+>)*';
/** Where a sentence (as plain text) sits in storage HTML: tags and spacing may sit between its words. */
export function findSentence(storage, sentence) {
  const toks = String(sentence || '').trim().match(/[\p{L}\p{N}_'’-]+|[^\s\p{L}\p{N}_]/gu) || [];
  if (toks.length < 3) return null;
  const pat = toks.map((t) => [...t].map((c) => CHAR[c] || reEsc(c)).join('')).join(GAP);
  const m = new RegExp(pat, 'u').exec(storage);
  if (!m) return null;
  return { start: m.index, end: m.index + m[0].length, html: m[0] };
}
/** Tags inside a slice of HTML open and close in pairs (so it can be swapped out without breaking the page). */
function balanced(html) {
  const st = [];
  for (const t of html.matchAll(/<(\/?)([a-zA-Z][\w:-]*)[^>]*?(\/?)>/g)) {
    if (t[3]) continue;
    if (!t[1]) st.push(t[2]); else if (st.pop() !== t[2]) return false;
  }
  return !st.length;
}
const today = () => new Date().toISOString().slice(0, 10);
/** Replace the stale sentence with what Jira says now, with a dated marker; the old wording stays in page history. */
export function rewriteLine(storage, row) {
  let line = correctedLine(row);
  if (!line) return null;
  // only a line that is just the bug-state statement: a longer sentence (or a lead-in to a list) carries more than the state, so it gets a note
  let rest = String(row.context || '');
  // the stale words must be in this sentence (not in a lead-in line or the heading above it)
  const cue = String(row.result?.says || '').toLowerCase();
  if (!cue || !rest.toLowerCase().includes(cue)) return null;
  const sum = row.issue?.summary; const hadSum = sum && sum.length > 8 && rest.includes(sum); if (hadSum) rest = rest.replace(sum, ' ');
  if (/:\s*$/.test(rest.trim()) || rest.split(/\s+/).filter((w) => /\w{2,}/.test(w)).length > 16) return null;
  const at = findSentence(storage, row.context);
  if (!at) return null;
  // the match may start or end with a dangling tag: keep those outside the swap
  let { start, end } = at;
  for (;;) { const m = /^<[^>]+>/.exec(storage.slice(start, end)); if (!m) break; start += m[0].length; }
  for (;;) { const m = /<[^>]+>$/.exec(storage.slice(start, end)); if (!m) break; end -= m[0].length; }
  if (!balanced(storage.slice(start, end))) return null;
  const key = row.result?.key || row.keys[0];
  // name the bug, so the line still says what it is about
  if (sum && sum.trim()) { const s = sum.trim(); line = line.replace(key, key + ' (' + (s.length > 90 ? s.slice(0, s.lastIndexOf(' ', 88)) + '…' : s) + ')'); }
  const link = row.issue?.url ? '<a href="' + esc(row.issue.url) + '">' + esc(key) + '</a>' : esc(key);
  const html = esc(line).replace(esc(key), link) + ' <em>(Driftcheck, ' + today() + ': rewritten to match Jira; the old wording is in page history.)</em>';
  return storage.slice(0, start) + html + storage.slice(end);
}

/** Page version message for the notes added (or lines rewritten) in one save. */
export function noteSummary(rows) {
  // several lines about one work item: name it once
  const byKey = new Map();
  for (const r of rows) { const k = r.keys[0] + '|' + (r.how === 'rewrote' ? 'r' : 'n'); if (!byKey.has(k)) byKey.set(k, { ...r, n: 0 }); byKey.get(k).n++; }
  if (byKey.size < rows.length) {
    const s = [...byKey.values()].map((r) => (r.how === 'rewrote' ? 'rewrote ' + (r.n > 1 ? r.n + ' lines' : 'the line') + ' about ' : 'added ' + (r.n > 1 ? r.n + ' fixed-in notes' : 'a fixed-in note') + ' for ') + r.keys[0] + ' (Jira: ' + r.result.jira + ')').join('; ');
    return s.length > 230 ? s.slice(0, 227) + '...' : s;
  }
  const rw = rows.filter((r) => r.how === 'rewrote'), nt = rows.filter((r) => r.how !== 'rewrote');
  if (rows.length === 1) return (rw.length ? 'rewrote the line about ' : rows[0].how === 'struck' ? 'struck the old line through and added a fixed-in note for ' : 'added a fixed-in note for ') + rows[0].keys[0] + ' (Jira: ' + rows[0].result.jira + ')';
  const part = (xs, verb, one, many) => xs.length ? verb + ' ' + xs.length + ' ' + (xs.length === 1 ? one : many) + ': ' + xs.map((r) => r.keys[0] + ' (Jira: ' + r.result.jira + ')').join('; ') : null;
  const s = [part(rw, 'rewrote', 'line', 'lines'), part(nt, 'added', 'fixed-in note', 'fixed-in notes')].filter(Boolean).join('; ');
  return s.length > 230 ? s.slice(0, 227) + '...' : s;
}

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Strike through the stale sentence (when it holds the stale words and can be wrapped without breaking the page); the note under
 *  it says what Jira shows now, so the article no longer contradicts itself. Null when it can't be struck safely. */
export function strikeSentence(storage, row) {
  const cue = String(row.result?.says || '').toLowerCase();
  if (!cue || !String(row.context || '').toLowerCase().includes(cue)) return null;
  const at = findSentence(storage, row.context);
  if (!at) return null;
  let { start, end } = at;
  for (;;) { const m = /^<[^>]+>/.exec(storage.slice(start, end)); if (!m) break; start += m[0].length; }
  for (;;) { const m = /<[^>]+>$/.exec(storage.slice(start, end)); if (!m) break; end -= m[0].length; }
  const html = storage.slice(start, end);
  if (!balanced(html) || /<(s|del|strike)\b/i.test(storage.slice(Math.max(0, start - 12), start)) || /<\/?(p|li|td|tr|table|ul|ol|h\d|ac:)/i.test(html)) return null;
  return storage.slice(0, start) + '<s>' + html + '</s>' + storage.slice(end);
}

/** Insert a dated "fixed in" note right after the block that holds the stale sentence. */
export function addNote(storage, row) {
  const key = row.keys[0];
  const words = row.context.replace(/\s+/g, ' ').split(' ').filter((w) => w.length > 3 && !w.includes(key)).slice(0, 4);
  // find the occurrence of the key whose surrounding block contains the sentence's words
  let at = -1, from = 0;
  // the sentence itself, found in the page: its block gets the note (a line that only points back to the bug, "since the bug
  // has not been fixed yet", has no key in it, and the key's first mention may be the import banner)
  const hit = findSentence(storage, row.context);
  if (hit) at = hit.start;
  for (; at < 0;) {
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
  let note = row.result.note;
  // the stale sentence is struck through (it stays readable, and in page history) when it can be wrapped safely; the note
  // sits after its block, so the strike's positions (before the note) stay valid
  const struck = hit ? strikeSentence(storage, row) : null;
  const strike = (s) => (struck ? strikeSentence(s, row) || s : s);
  if (struck) note = note.replace(/^(Update \(Driftcheck[^)]*\): )/, '$1the struck sentence above is out of date. ');
  // the same block already carries a Driftcheck note for this key (two stale lines in one paragraph): one note covers both
  const after = storage.slice(m.index + m[0].length, m.index + m[0].length + 900), before = storage.slice(Math.max(0, m.index - 900), m.index);
  if ((/^<ac:structured-macro ac:name="info"/.test(after) && /^[\s\S]*?Update \(Driftcheck[^<]*/.exec(after)?.[0].includes(key)) || new RegExp('<em>Update \\(Driftcheck[^<]*' + reEsc(key) + '[^<]*</em>$').test(before)) return strike(storage);
  if (m[1] === 'p' && !/<(li|td)\b[^>]*>(?:(?!<\/(li|td)>)[\s\S])*$/.test(storage.slice(0, at))) {
    const panel = '<ac:structured-macro ac:name="info" ac:schema-version="1"><ac:rich-text-body><p>' + esc(note) + '</p></ac:rich-text-body></ac:structured-macro>';
    return strike(storage.slice(0, m.index + m[0].length) + panel + storage.slice(m.index + m[0].length));
  }
  return strike(storage.slice(0, m.index) + ' <em>' + esc(note) + '</em>' + storage.slice(m.index));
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
/** Atlassian's own page furniture that means nothing in a copy: the "Page Migrated" box (the import note links the live copy
 *  instead), the page-properties table that only says "robots: noindex", and the authors' hidden template instructions. */
export function dropClutter(s) {
  return String(s)
    .replace(/<ac:structured-macro ac:name="(?:info|note|warning)"[^>]*>(?:(?!<\/ac:structured-macro>)[\s\S])*?<ac:parameter ac:name="title">\s*Page Migrated\s*<\/ac:parameter>[\s\S]*?<\/ac:structured-macro>/gi, '')
    .replace(/<ac:structured-macro ac:name="details"[^>]*>\s*<ac:rich-text-body>\s*<table>\s*<tbody>(?:\s*<tr>\s*<t[hd]>[^<]*<\/t[hd]>\s*<t[hd]>[^<]*<\/t[hd]>\s*<\/tr>)*\s*<\/tbody>\s*<\/table>\s*<\/ac:rich-text-body>\s*<\/ac:structured-macro>/gi, (m) => (/robots|noindex/i.test(m) ? '' : m))
    .replace(/<ac:structured-macro ac:name="hide"[^>]*>[\s\S]*?<\/ac:structured-macro>/gi, '');
}

export function importedArticle(p) {
  const src = 'https://confluence.atlassian.com' + p._links.webui;
  const srcSpace = /\/spaces\/([^/]+)\//.test(src) ? src : 'https://confluence.atlassian.com/spaces/' + p.space.key + '/pages/' + p.id;
  const live = /https:\/\/support\.atlassian\.com\/[^"<\s]+/.exec(p.body.storage.value || '');
  const liveNote = live ? '<p>Atlassian has since moved this article to <a href="' + esc(live[0]) + '">support.atlassian.com</a>; check the live copy there.</p>' : '';
  const head = '<ac:structured-macro ac:name="note" ac:schema-version="1"><ac:rich-text-body><p>Imported from Atlassian\'s public docs: <a href="' + esc(srcSpace) + '">' + esc(p.title) + '</a> (space ' + esc(p.space.key) + ', last edited ' + esc((p.version?.when || '').slice(0, 10)) + '). The work items it cites live on <a href="' + PUBLIC_JIRA + '">jira.atlassian.com</a>.</p>' + liveNote + '</ac:rich-text-body></ac:structured-macro>';
  const body = dropClutter(p.body.storage.value || '');
  return { head, title: p.title.slice(0, 230), body: head + sanitize(body), flatBody: head + flatten(sanitize(body)) };
}

/** Copies Atlassian public KB/doc articles (by page id on confluence.atlassian.com) into a space, each with its source link. */
export async function importArticles({ spaceKey, ids, reset = false }) {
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
    if (exists) {
      // the support demo runs again on a page an earlier run already fixed: put the source copy back as a new version
      if (reset) {
        const cur = await (await conf(route`/wiki/api/v2/pages/${exists.id}`)).json();
        const put = (value) => conf(route`/wiki/api/v2/pages/${exists.id}`, 'PUT', { id: exists.id, status: 'current', title, body: { representation: 'storage', value }, version: { number: (cur.version?.number || 1) + 1, message: 'Demo reset: fresh copy of the source article (Driftcheck)' } });
        let u = await put(art.body); if (u.status === 400) u = await put(art.flatBody);
        if (!u.ok) { made.push({ id, title, error: 'reset ' + u.status + ' ' + (await u.text()).slice(0, 160) }); continue; }
      }
      made.push({ id, pageId: exists.id, title, existed: true, reset }); continue;
    }
    let c = await conf(route`/wiki/api/v2/pages`, 'POST', { spaceId, parentId: parent.id, status: 'current', title, body: { representation: 'storage', value: art.body } });
    // some macros (code blocks with odd parameters) are refused by the cloud editor: retry with every macro flattened to its text
    if (c.status === 400) c = await conf(route`/wiki/api/v2/pages`, 'POST', { spaceId, parentId: parent.id, status: 'current', title, body: { representation: 'storage', value: art.flatBody } });
    if (!c.ok) { made.push({ id, title, error: 'create ' + c.status + ' ' + (await c.text()).slice(0, 160) }); continue; }
    const np = await c.json();
    made.push({ id, pageId: np.id, title });
  }
  return { parentId: parent.id, pages: made };
}
