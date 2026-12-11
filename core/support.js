// Support requests that link knowledge-base articles: which articles a request links, which release the customer runs,
// and what a stale bug-state line in a linked article means for this one customer. Pure; shared by the app and tests.
import { parseVer, cmpVer } from './kb.js';

const URL_RE = /https?:\/\/[^\s"'<>\])]+/g;
/** Article links in request text: this site's Confluence pages, confluence.atlassian.com pages and support.atlassian.com KB articles. */
export function articleLinks(text, siteHost) {
  const out = []; const seen = new Set();
  for (const m of String(text || '').matchAll(URL_RE)) {
    let raw = m[0].replace(/[.,;:!?]+$/, '');
    let u; try { u = new URL(raw); } catch (e) { continue; }
    const host = u.hostname.toLowerCase();
    let a = null;
    if (/(^|\.)support\.atlassian\.com$/.test(host) && /\/kb\//.test(u.pathname)) a = { source: 'atlassian-support', url: u.origin + u.pathname };
    else if (/(^|\.)confluence\.atlassian\.com$/.test(host)) {
      const id = u.searchParams.get('pageId') || (u.pathname.match(/\/pages\/(\d+)/) || [])[1] || null;
      a = { source: 'atlassian-confluence', url: u.origin + u.pathname + (u.searchParams.get('pageId') ? '?pageId=' + id : ''), pageId: id };
    } else if ((siteHost ? host === siteHost.toLowerCase() : /\.atlassian\.net$/.test(host)) && /^\/wiki\//.test(u.pathname)) {
      const id = u.searchParams.get('pageId') || (u.pathname.match(/\/pages\/(?:edit-v2\/)?(\d+)/) || [])[1] || null;
      const tiny = (u.pathname.match(/^\/wiki\/x\/([A-Za-z0-9_-]+)/) || [])[1] || null;
      if (id || tiny) a = { source: 'site', url: u.origin + u.pathname + (u.searchParams.get('pageId') ? '?pageId=' + id : ''), pageId: id, tiny };
    }
    if (!a) continue;
    const k = a.pageId ? a.source + ':' + a.pageId : a.url;
    if (seen.has(k)) continue; seen.add(k); out.push(a);
  }
  return out;
}

/** Confluence tiny link code (/wiki/x/ABC) to its page id. */
export function tinyToId(code) {
  try {
    let s = String(code).replace(/-/g, '/').replace(/_/g, '+');
    while (s.length % 4) s += '=';
    const bin = atob(s); let n = 0n;
    for (let i = bin.length - 1; i >= 0; i--) n = (n << 8n) + BigInt(bin.charCodeAt(i));
    return n > 0n ? n.toString() : null;
  } catch (e) { return null; }
}

/** Plain text of an ADF document (Jira description / comment), links included as their URLs. */
export function adfText(node) {
  if (!node) return '';
  if (typeof node === 'string') return node;
  let s = '';
  if (node.type === 'text') { s += node.text || ''; for (const m of node.marks || []) if (m.type === 'link' && m.attrs?.href && m.attrs.href !== node.text) s += ' ' + m.attrs.href + ' '; }
  if ((node.type === 'inlineCard' || node.type === 'blockCard' || node.type === 'embedCard') && node.attrs?.url) s += ' ' + node.attrs.url + ' ';
  if (node.type === 'hardBreak') s += '\n';
  for (const c of node.content || []) s += adfText(c);
  if (/^(paragraph|heading|listItem|codeBlock|blockquote|panel)$/.test(node.type || '')) s += '\n';
  return s;
}

const PRODUCTS = [
  ['Jira Service Management', /\b(jira\s+service\s+(management|desk)|jsm|jsd)\b/i],
  ['Jira', /\bjira(\s+(software|core|data\s+center|server|dc))*\b/i],
  ['Confluence', /\bconfluence(\s+(data\s+center|server|dc))*\b/i],
  ['Bitbucket', /\bbitbucket(\s+(data\s+center|server|dc))*\b/i],
  ['Bamboo', /\bbamboo\b/i], ['Crowd', /\bcrowd\b/i],
];
/**
 * The release the customer says they run: "We're on Jira 9.12.4", "Confluence Data Center 8.5.3", "version: 9.12.4".
 * Returns { product, ver: [maj, min, patch], name, label } or null.
 */
export function customerVersion(text, fieldVersions = []) {
  const t = String(text || '');
  const re = /\b(jira(?:\s+(?:software|core|service\s+management|service\s+desk))?|confluence|bitbucket|bamboo|crowd|jsm)(?:\s+(?:data\s+center|server|dc))?\s*(?:\(?\s*(?:version|v\.?|ver\.?)\s*)?(\d{1,2}\.\d{1,2}(?:\.\d{1,3})?)\b/gi;
  for (const m of t.matchAll(re)) {
    const prod = PRODUCTS.find(([, r]) => r.test(m[1]))?.[0] || m[1];
    const ver = parseVer(m[2]);
    if (ver && ver[0] >= 2 && ver[0] <= 30) return { product: prod, ver, name: m[2], label: prod + ' ' + m[2] };
  }
  const m = /\b(?:version|running|on|upgraded\s+to)\s*:?\s*v?(\d{1,2}\.\d{1,2}\.\d{1,3})\b/i.exec(t);
  if (m) return { product: null, ver: parseVer(m[1]), name: m[1], label: m[1] };
  const fv = (fieldVersions || []).map((v) => (typeof v === 'string' ? v : v?.name)).find((n) => parseVer(n));
  if (fv) return { product: null, ver: parseVer(fv), name: fv, label: fv };
  return null;
}

const shownVers = (names) => (names || []).map((n) => ({ name: n, ver: parseVer(n) })).filter((v) => v.ver && !/-OD-|\bOD\d/i.test(v.name));
/**
 * What a stale bug-state finding means for a customer on version cv.
 * finding: { kind, key, jira, ticket: { state, resolution, resolved, fixVersions: [{name, ver}] } } (core/kb.js judgeKb output)
 * Returns { status: 'has-fix' | 'needs-upgrade' | 'no-fix-coming' | 'unknown', upgradeTo, line }.
 */
export function forCustomer(f, cv) {
  const st = f.ticket || {};
  if (f.kind === 'says-tracked-but-closed-unfixed') return { status: 'no-fix-coming', upgradeTo: null, line: 'Atlassian closed ' + f.key + ' as ' + st.resolution + (st.resolved ? ' on ' + st.resolved : '') + ', so no fix is coming under it.' };
  const vers = (st.fixVersions || []).filter((v) => v.ver && !/-OD-|\bOD\d/i.test(v.name));
  if (!vers.length) return { status: 'unknown', upgradeTo: null, line: f.key + ' is ' + f.jira + '.' };
  if (!cv || !cv.ver) {
    const s = [...vers].sort((a, b) => cmpVer(a.ver, b.ver));
    return { status: 'unknown', upgradeTo: null, line: 'The fix is in ' + s.map((v) => v.name).join(', ') + '; on earlier releases the workaround still applies.' };
  }
  const v = cv.ver;
  const same = vers.filter((x) => x.ver[0] === v[0] && x.ver[1] === v[1]).sort((a, b) => cmpVer(a.ver, b.ver));
  const later = vers.filter((x) => cmpVer(x.ver, v) > 0).sort((a, b) => cmpVer(a.ver, b.ver));
  // the customer's own release line got the fix: compare within the line. Otherwise the release has the fix only when
  // every line that got it is older (the fix carried forward); a fix on a newer line means this line never got it.
  const lineOf = (x) => [x.ver[0], x.ver[1], 0];
  const has = same.length ? cmpVer(v, same[0].ver) >= 0 : vers.every((x) => cmpVer(lineOf(x), [v[0], v[1], 0]) < 0);
  if (has) { const from = same[0] || [...vers].sort((a, b) => cmpVer(b.ver, a.ver))[0]; return { status: 'has-fix', upgradeTo: null, line: 'You run ' + cv.label + ', which has the fix (from ' + from.name + '), so the workaround isn\'t needed.' }; }
  const to = same.find((x) => cmpVer(x.ver, v) > 0) || later[0];
  return { status: 'needs-upgrade', upgradeTo: to ? to.name : null, line: 'You run ' + cv.label + ', which doesn\'t have the fix yet: the workaround still applies' + (to ? ', and ' + to.name + ' or later fixes it' : '') + '.' };
}

/** The reply an agent can send the customer about one stale line in an article they were sent. */
export function replyText({ title, f, cv }) {
  const fc = forCustomer(f, cv);
  const art = title ? '"' + title + '"' : 'the article we linked';
  const said = f.kind === 'says-tracked-but-closed-unfixed' ? 'points to ' + f.key + ' as work still in progress' : 'describes ' + f.key + ' as still open';
  const jira = f.kind === 'says-tracked-but-closed-unfixed' ? fc.line : 'Jira shows it ' + f.jira + '.';
  const tail = f.kind === 'says-tracked-but-closed-unfixed' ? ' The workaround in the article is the long-term answer.' : ' ' + fc.line;
  return 'A correction to ' + art + ': it ' + said + ', but that is out of date. ' + jira + tail;
}

const STATUS_WORDS = { 'has-fix': 'Already fixed for this customer', 'needs-upgrade': 'Still affected', 'unknown': '' };
/** Short internal note for the request when a reply linked an article with a stale line. */
export function internalNote({ title, url, f, cv, sentence }) {
  const fc = forCustomer(f, cv);
  return 'Driftcheck: the article "' + (title || url) + '" linked on this request says "' + String(sentence || f.says).slice(0, 220) + '". ' +
    (f.kind === 'says-tracked-but-closed-unfixed' ? fc.line : 'Jira: ' + f.key + ' ' + f.jira + '.') + (cv && f.kind !== 'says-tracked-but-closed-unfixed' ? ' ' + (STATUS_WORDS[fc.status] ? STATUS_WORDS[fc.status] + ': ' : '') + fc.line : '') +
    ' Open the Driftcheck panel on this request to send a correction or fix the article.';
}
