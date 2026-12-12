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

/** The product a public work item belongs to (its fix versions are that product's releases), or null for keys of your own Jira. */
export function productOfKey(key) {
  const p = String(key || '').split('-')[0].toUpperCase();
  return ({ JRA: 'Jira', JRASERVER: 'Jira', JRACLOUD: 'Jira', JSWSERVER: 'Jira', JSWCLOUD: 'Jira', JSDSERVER: 'Jira Service Management', JSDCLOUD: 'Jira Service Management', CONF: 'Confluence', CONFSERVER: 'Confluence', CONFCLOUD: 'Confluence', STASH: 'Bitbucket', BSERV: 'Bitbucket', BCLOUD: 'Bitbucket', BAM: 'Bamboo', CWD: 'Crowd', FE: 'Fisheye', CRUC: 'Crucible' })[p] || null;
}
// Jira Service Management runs on Jira: a Jira release and a JSM release are the same installation, never "another product"
const family = (p) => (p === 'Jira Service Management' ? 'Jira' : p);
/**
 * The customer named only releases of other products than the work item's ("Jira 8.20.10" on a Bitbucket bug): what to tell
 * the agent (line) and the customer (reply), or null. Checked for every verdict, so a no-fix or Cloud answer says it too.
 */
export function otherProduct(f, cv, noFix = false) {
  const pk = productOfKey(f.key);
  if (!cv || !pk || releaseFor(f, cv)) return null;
  const named = (cv.all || [cv]).filter((x) => x.product);
  if (!named.length || named.some((x) => family(x.product) === family(pk))) return null;
  return { product: pk, named: cv.label,
    line: ' The customer named ' + cv.label + ', not ' + (cv.cloud ? pk : 'a ' + pk + ' release') + ', so check that this ' + pk + ' bug is the one they hit.',
    reply: ' ' + f.key + ' is a ' + pk + ' bug, and you mentioned ' + cv.label + (noFix ? ', so it may not be the problem you see.' : ': if you see the problem in ' + pk + ', which ' + pk + (cv.cloud ? ' do you use (Cloud or Data Center, and which release)?' : ' release do you run?')) };
}
/** The customer's release of the product this finding is about: { ver, name, label } or null when they named only other products. */
// Jira Service Desk 3.3-3.8 to Jira 7.3-7.5, from Atlassian's "Jira applications compatibility matrix"; 3.0-3.2 match 7.0-7.2
// patch for patch, and 3.9-3.16 are Jira 7.6-7.13 with the same patch number
const JSD3 = { '3.3.0': '7.3.0', '3.3.1': '7.3.1', '3.4.0': '7.3.3', '3.4.1': '7.3.4', '3.4.2': '7.3.5', '3.5.0': '7.3.6', '3.5.1': '7.3.7', '3.5.2': '7.3.8', '3.5.3': '7.3.9',
  '3.6.0': '7.4.0', '3.6.1': '7.4.1', '3.6.2': '7.4.2', '3.6.4': '7.4.3', '3.7.0': '7.4.4', '3.7.1': '7.4.5', '3.7.2': '7.4.6', '3.8.1': '7.5.0', '3.8.2': '7.5.1', '3.8.3': '7.5.2', '3.8.4': '7.5.3', '3.8.5': '7.5.4' };
export function jsd3ToJira7(v) {
  const [, b, c = 0] = v;
  if (b <= 2) return [7, b, c];
  if (b >= 9 && b <= 16) return [7, b - 3, c];
  const j = JSD3['3.' + b + '.' + c]; return j ? j.split('.').map(Number) : null;
}
export function jira7ToJsd3(v) {
  const [, b, c = 0] = v;
  if (b <= 2) return [3, b, c];
  if (b >= 6 && b <= 13) return [3, b + 3, c];
  const k = Object.keys(JSD3).find((x) => JSD3[x] === '7.' + b + '.' + c); return k ? k.split('.').map(Number) : null;
}

export function releaseFor(f, cv) {
  if (!cv) return null;
  const prod = productOfKey(f.key);
  const all = cv.all || [cv];
  if (!prod) return all[0];
  const exact = all.find((x) => x.product === prod);
  if (exact) return exact;
  // Jira Agile (JSWSERVER before 7.0) had its own release numbers; Jira Software 7+ shares Jira's
  const bare = all.find((x) => !x.product);
  if (bare) return bare;
  // Jira and Jira Service Management Data Center ship together: Jira 8.x.y is JSM 4.x.y, Jira 9.x.y is JSM 5.x.y, from 10.0 the numbers match
  const JSM = 'Jira Service Management';
  const pair = prod === JSM ? all.find((x) => x.product === 'Jira' && x.ver) : prod === 'Jira' ? all.find((x) => x.product === JSM && x.ver) : null;
  if (pair) {
    // Jira 7.x shipped with Jira Service Desk 3.x on a table of its own (Atlassian's compatibility matrix)
    const v7 = pair.ver[0] === 3 && prod === 'Jira' ? jsd3ToJira7(pair.ver) : pair.ver[0] === 7 && prod === JSM ? jira7ToJsd3(pair.ver) : null;
    // the label leads with what the customer said ("Jira Service Management 5.4.10 (built on Jira 9.4.10)"), never a release they didn't name
    const label = (name) => pair.label + (prod === 'Jira' ? ' (built on Jira ' + name + ')' : ' (Jira Service Management ' + name + ')');
    if (v7) { const name = v7.join('.'); return { product: prod, ver: v7, name, label: label(name), mapped: true, asked: pair.label }; }
    const [a, b, c] = pair.ver, to = prod === JSM ? (a === 8 ? 4 : a === 9 ? 5 : a >= 10 ? a : null) : (a === 4 ? 8 : a === 5 ? 9 : a >= 10 ? a : null);
    if (to != null) { const ver = [to, b, c ?? 0]; const name = ver.slice(0, String(pair.name).split('.').length).join('.'); return { product: prod, ver, name, label: label(name), mapped: true, asked: pair.label }; }
  }
  return null;
}

const PRODUCTS = [
  ['Jira Service Management', /\b(jira\s+service\s+(management|desk)|jsm|jsd)\b/i],
  ['Jira', /\bjira(\s+(software|core|data\s+center|server|dc))*\b/i],
  ['Confluence', /\bconfluence(\s+(data\s+center|server|dc))*\b/i],
  ['Bitbucket', /\bbitbucket(\s+(data\s+center|server|dc))*\b/i],
  ['Bamboo', /\bbamboo\b/i], ['Crowd', /\bcrowd\b/i], ['Fisheye', /\bfisheye\b/i], ['Crucible', /\bcrucible\b/i],
];
/**
 * The release the customer says they run: "We're on Jira 9.12.4", "Confluence Data Center 8.5.3", "version: 9.12.4".
 * Returns { product, ver: [maj, min, patch], name, label } or null.
 */
export function customerVersion(text, fieldVersions = []) {
  const t = String(text || '');
  // "Jira 9.4.12", "Jira Data Center version 9.4.12", "Our Jira is on 9.4 LTS"
  const re = /\b(jira(?:\s+(?:software|core|service\s+management|service\s+desk))?|confluence|bitbucket|bamboo|crowd|fisheye|crucible|jsm)(?:\s+(?:data\s+center|server|dc))?(?:\s+(?:is|are|runs?|running|still|now|currently|on|at)){0,3}\s*(?:\(?\s*(?:version|v\.?|ver\.?)\s*)?(\d{1,2}\.\d{1,2}(?:\.\d{1,3})?)\b/gi;
  // every product the customer names with a release ("Jira 9.12.3 with Bitbucket 8.19.5"): a finding is judged against its own product's
  const all = [];
  for (const m of t.matchAll(re)) {
    const prod = PRODUCTS.find(([, r]) => r.test(m[1]))?.[0] || m[1];
    const ver = parseVer(m[2]);
    if (ver && ver[0] >= 2 && ver[0] <= 30 && !all.some((x) => x.product === prod)) all.push({ product: prod, ver, name: m[2], label: prod + ' ' + m[2] });
  }
  if (all.length) return { ...all[0], all, label: all.map((x) => x.label).join(', ') };
  // "we're on Jira Cloud", "latest cloud": Cloud has no release number; its fixes arrive without an upgrade
  if (/\bcloud\b/i.test(t) && !/\b(data\s+center|server|migrat\w*)\b/i.test(t)) {
    const prod = PRODUCTS.find(([, r]) => r.test(t))?.[0] || null;
    const c = { product: prod, ver: null, cloud: true, name: 'Cloud', label: (prod ? prod + ' ' : '') + 'Cloud' };
    return { ...c, all: [c] };
  }
  const m = /\b(?:version|running|on|upgraded\s+to)\s*:?\s*v?(\d{1,2}\.\d{1,2}\.\d{1,3})\b/i.exec(t) || /\b(?:version|running|on|upgraded\s+to)\s*:?\s*v?(\d{1,2}\.\d{1,2})\s*LTS\b/i.exec(t);
  if (m) return { product: null, ver: parseVer(m[1]), name: m[1], label: m[1] };
  const fv = (fieldVersions || []).map((v) => (typeof v === 'string' ? v : v?.name)).find((n) => parseVer(n));
  if (fv) return { product: null, ver: parseVer(fv), name: fv, label: fv };
  return null;
}

/**
 * The releases that fix it, from the customer's line up: "9.4.18 or a later 9.4.x, or 9.11.0 or later".
 * Backports reach one line each, so only the newest fix carries "or later"; "9.4.18 or later" would cover 9.5 to 9.10, which never got it.
 */
function ladder(vers, v) {
  const lines = new Map();
  for (const x of vers) { const k = x.ver[0] + '.' + x.ver[1]; if (cmpVer([x.ver[0], x.ver[1], 0], [v[0], v[1], 0]) < 0) continue; if (k === v[0] + '.' + v[1] && cmpVer(x.ver, v) <= 0) continue; if (!lines.has(k) || cmpVer(x.ver, lines.get(k).ver) < 0) lines.set(k, x); }
  const s = [...lines.values()].sort((a, b) => cmpVer(a.ver, b.ver));
  if (!s.length) return '';
  const parts = s.map((x, i) => i === s.length - 1 ? x.name + ' or later' : x.name + ' or a later ' + x.ver[0] + '.' + x.ver[1] + '.x');
  return parts.length === 1 ? parts[0] : parts.slice(0, -1).join(', ') + ', or ' + parts[parts.length - 1];
}
const STATE_BUG = /\b(out\s+of\s+sync|corrupt\w*|inconsisten\w*|duplicat\w*|orphan\w*|data\s+loss|lost\s+(data|pages?|attachments?|comments?)|stale\s+(index|cache))\b/i;
const shownVers = (names) => (names || []).map((n) => ({ name: n, ver: parseVer(n) })).filter((v) => v.ver && !/-OD-|\bOD\d/i.test(v.name));
/**
 * What a stale bug-state finding means for a customer on version cv.
 * finding: { kind, key, jira, ticket: { state, resolution, resolved, fixVersions: [{name, ver}] } } (core/kb.js judgeKb output)
 * Returns { status: 'has-fix' | 'needs-upgrade' | 'no-fix-coming' | 'check-rollout' | 'unknown', upgradeTo, line }.
 */
export function forCustomer(f, cv) {
  const st = f.ticket || {};
  // every verdict carries the product mismatch, when there is one: the agent's line says it, the customer's reply asks
  const other = otherProduct(f, cv, f.kind === 'says-tracked-but-closed-unfixed');
  const mark = (r) => (other ? { ...r, otherProduct: true, line: other.line.trim() + ' ' + r.line, reply: (r.reply || r.line) + other.reply } : r);
  if (f.kind === 'says-tracked-but-closed-unfixed') {
    const who = (productOfKey(f.key) ? 'Atlassian' : 'Jira shows that the team') + ' closed ' + f.key + ' as ' + st.resolution + (st.resolved ? ' on ' + st.resolved : '');
    const why = noFixWhy(st.resolution);
    const base = who + (why === 'obsolete' ? ': no fix is coming under it, and it may no longer apply to current releases.' : why === 'not-reproduced' ? ': no fix was made under it.' : why === 'unreviewed' ? ' without a fix, so none is coming under it.' : ', so no fix is coming under it.');
    return mark({ status: 'no-fix-coming', upgradeTo: null, line: base, reply: base });
  }
  // a Cloud customer: Data Center fix versions say nothing about their site; a Cloud work item fixed means their site has it
  const c0 = cv && (releaseFor(f, cv) || cv);
  if (c0 && c0.cloud) {
    if (productOfKey(f.key) && !/^[A-Z]+CLOUD-\d/i.test(f.key)) return mark({ status: 'unknown', upgradeTo: null, line: 'The customer is on ' + c0.label + ', and ' + f.key + ' is a Data Center work item: its fix releases don\'t apply to a Cloud site. Ask whether they still see the problem before sending the workaround.', reply: 'You\'re on ' + c0.label + ', and ' + f.key + ' is a Data Center work item, so its fix releases don\'t apply to your site. Are you still seeing the problem?' });
    if (st.state ? st.state === 'fixed' : /^(fixed|done)$/i.test(st.resolution || '')) return mark({ status: 'has-fix', upgradeTo: null, line: 'The customer is on ' + c0.label + ', which gets fixes without an upgrade; Jira shows ' + f.key + ' fixed' + (st.resolved ? ' on ' + st.resolved : '') + ', so the workaround for that bug shouldn\'t be needed. If the problem persists, it has another cause.', reply: 'You\'re on ' + c0.label + ', which gets fixes without an upgrade, so you shouldn\'t need the workaround for ' + f.key + '. If you still see the problem, it has another cause, so let us know.' });
  }
  // a Data Center or Server customer and a Cloud work item: its fix reaches Cloud sites, not their release
  if (c0 && !c0.cloud && /^[A-Z]+CLOUD-\d/i.test(f.key)) return mark({ status: 'unknown', upgradeTo: null, line: 'The customer is on ' + c0.label + ', and ' + f.key + ' is a Cloud work item: its fix reaches Cloud sites, not Data Center releases. Look for a matching Data Center work item before dropping the workaround.', reply: 'You\'re on ' + c0.label + ', and ' + f.key + ' tracks the problem on Cloud, so its fix doesn\'t tell us about your release. Are you still seeing the problem?' });
  let vers = (st.fixVersions || []).filter((v) => v.ver && !/-OD-|\bOD\d/i.test(v.name));
  // a fix version named for a separate component ("Discovery 3.1.9" on a Jira Service Management work item) is not a release of the product the customer named
  const pk = productOfKey(f.key);
  const ok = new Set(['v', 'version', 'release', 'lts', 'server', 'dc', 'data', 'center', ...(pk ? pk.toLowerCase().split(' ') : []), ...(/^Jira/.test(pk || '') ? ['jira', 'jsm', 'jsd', 'service', 'management', 'desk', 'software', 'core'] : [])]);
  const foreign = (n) => { const m = /^([A-Za-z][A-Za-z .+-]*?)\s*v?\d/.exec(String(n || '')); return !!m && m[1].trim().toLowerCase().split(/[\s.+-]+/).some((w) => w && !ok.has(w)); };
  if (vers.length && vers.every((x) => foreign(x.name))) {
    const names = vers.map((x) => x.name).join(', ');
    return mark({ status: 'unknown', upgradeTo: null, line: 'Jira lists the fix for ' + f.key + ' in ' + names + ', a release of a separate component' + (cv ? ', not of ' + cv.label : '') + '. Ask which version of that component the customer runs before dropping the workaround.', reply: 'Jira lists the fix for ' + f.key + ' in ' + names + '. Which version of that are you running? On an earlier one, the workaround in the article still applies.' });
  }
  vers = vers.filter((x) => !foreign(x.name));
  // internal work items (an IT problem record) carry no release: the fix is rolled out, not installed by the customer
  if (!vers.length) return mark({ status: 'check-rollout', upgradeTo: null, line: 'Jira names no release for the fix, so check that it has reached this user before dropping the workaround.', reply: 'If you still see the problem, the workaround in the article still applies.' });
  const asked = cv;
  cv = releaseFor(f, cv);
  // Jira Agile add-on releases (JSWSERVER fixed in 6.x and earlier) are not Jira releases
  const agileOnly = /^JSWSERVER-/i.test(f.key) && vers.every((x) => x.ver[0] < 7);
  if (!cv || !cv.ver || agileOnly) {
    const s = [...vers].sort((a, b) => cmpVer(a.ver, b.ver));
    const prod = productOfKey(f.key) || 'the product';
    const why = asked && (!cv || agileOnly) && !other ? 'The customer named ' + asked.label + ', not their ' + (agileOnly ? 'Jira Agile' : prod) + ' release. ' : '';
    const fixIn = 'The fix is in ' + (agileOnly ? 'Jira Agile ' : '') + s.map((v) => v.name).join(', ') + '; on earlier releases the workaround still applies.';
    return mark({ status: 'unknown', upgradeTo: null, line: why + fixIn, reply: fixIn });
  }
  const v = cv.ver;
  // a mapped release ("JSM 5.4.10" judged as Jira 9.4.10): the fix versions are the work item's product's, so name it
  const pn = cv.mapped ? cv.product + ' ' : '';
  // a release line without a patch level ("9.4 LTS"): when the line got the fix in a bug-fix release, the answer depends on the patch level
  const lineOnly = !/\d+\.\d+\.\d+/.test(String(cv.name || ''));
  const inLine = vers.filter((x) => x.ver[0] === v[0] && x.ver[1] === v[1] && x.ver[2] > 0).sort((a, b) => cmpVer(a.ver, b.ver))[0];
  if (lineOnly && inLine) {
    const ln = v[0] + '.' + v[1], their = pn && cv.asked ? cv.asked + '.x' : ln + '.x';
    return { status: 'unknown', upgradeTo: inLine.name, line: 'The customer named ' + (pn ? cv.label + ', a release line' : 'the ' + ln + ' line') + ', not a release. On that line the fix is in ' + pn + inLine.name + ': from ' + inLine.name + ' the workaround isn\'t needed; on earlier ' + ln + '.x releases it still applies. Ask which ' + their + ' release they run.', reply: 'On the ' + pn + ln + ' line the fix is in ' + inLine.name + '. If you run ' + pn + inLine.name + ' or later, the workaround isn\'t needed; on an earlier ' + pn + ln + '.x release it still applies until you upgrade. Which ' + their + ' release are you on?' };
  }
  const same = vers.filter((x) => x.ver[0] === v[0] && x.ver[1] === v[1]).sort((a, b) => cmpVer(a.ver, b.ver));
  const later = vers.filter((x) => cmpVer(x.ver, v) > 0).sort((a, b) => cmpVer(a.ver, b.ver));
  // the customer's own release line got the fix: compare within the line. Otherwise the release has the fix only when
  // every line that got it is older (the fix carried forward); a fix on a newer line means this line never got it.
  const lineOf = (x) => [x.ver[0], x.ver[1], 0];
  const has = same.length ? cmpVer(v, same[0].ver) >= 0 : vers.every((x) => cmpVer(lineOf(x), [v[0], v[1], 0]) < 0);
  // a fix in an older feature release (x.y.0) and again on a newer line: Jira doesn't say whether the releases in between carry it
  const olderFeature = !has && !same.length ? vers.filter((x) => cmpVer(lineOf(x), [v[0], v[1], 0]) < 0 && !x.ver[2]).sort((a, b) => cmpVer(b.ver, a.ver))[0] : null;
  if (olderFeature) {
    const next = later[0];
    return { status: 'unknown', upgradeTo: next ? next.name : null, line: 'Jira lists the fix in ' + pn + olderFeature.name + ', a feature release before ' + cv.label + ', and again in ' + (next ? next.name : 'a later line') + ', so it doesn\'t say whether ' + cv.label + ' has it. Check the release notes before dropping the workaround.', reply: 'Jira lists the fix in ' + olderFeature.name + (next ? ' and ' + next.name : '') + '. If you still see the problem on ' + cv.label + ', the workaround in the article still applies' + (next ? ', and ' + next.name + ' or later fixes it' : '') + '.' };
  }
  if (has) {
    const from = same[0] || [...vers].sort((a, b) => cmpVer(b.ver, a.ver))[0];
    // a bug that leaves bad data behind (a table out of sync, corrupt index): the upgrade stops it, it doesn't repair what it already did
    if (STATE_BUG.test(st.summary || '')) return { status: 'has-fix', upgradeTo: null, stateBug: true, line: 'You run ' + cv.label + ', which has the fix (from ' + pn + from.name + '), so it shouldn\'t happen again; data the bug already changed may still need the repair steps in the article.' };
    return { status: 'has-fix', upgradeTo: null, line: 'You run ' + cv.label + ', which has the fix for ' + f.key + ' (from ' + pn + from.name + '), so you don\'t need the workaround for that bug. If you still see the problem, it has another cause.' };
  }
  const to = same.find((x) => cmpVer(x.ver, v) > 0) || later[0];
  const lad = (pn && ladder(vers, v) ? pn : '') + ladder(vers, v);
  // the fix went only to newer lines: say plainly that no release of the customer's line will get it
  if (!same.length && to) return { status: 'needs-upgrade', upgradeTo: to.name, line: 'You run ' + cv.label + '. No ' + pn + v[0] + '.' + v[1] + '.x release has the fix, so the workaround still applies until you upgrade to ' + lad + '.' };
  return { status: 'needs-upgrade', upgradeTo: to ? to.name : null, line: 'You run ' + cv.label + ', which doesn\'t have the fix yet: the workaround still applies' + (lad ? ' until you upgrade to ' + lad : '') + '.' };
}

/** Why a work item was closed without a fix: 'wont-fix' (a decision), 'obsolete', 'not-reproduced' or 'unreviewed' (timed out). */
export function noFixWhy(res) {
  const r = String(res || '');
  if (/obsolete/i.test(r)) return 'obsolete';
  if (/timed out|low engagement|not being considered/i.test(r)) return 'unreviewed';
  if (/cannot reproduce|incomplete|answered|handled by support|not a bug|invalid/i.test(r)) return 'not-reproduced';
  return 'wont-fix';
}
const NOFIX_TAIL = { 'wont-fix': ' The workaround in the article is the long-term answer.', obsolete: ' If it still happens on your release, the workaround in the article remains the way around it.', 'not-reproduced': ' If it still happens for you, the workaround in the article remains the way around it.', unreviewed: ' The workaround in the article remains the way around it.' };

/** The reply an agent can send the customer about one stale line in an article they were sent. */
export function replyText({ title, f, cv }) {
  const fc = forCustomer(f, cv);
  // a long title quoted in full reads machine-made: name it only when short
  const t0 = String(title || '').replace(/^["“”']+|["“”']+$/g, '').replace(/"/g, '\u201d');
  const art = t0 && t0.length <= 60 ? '"' + t0 + '"' : 'the article linked here';
  const listed = /\b(known\s+(issues?|bugs?|problems?|limitations?)|open\s+(issues|bugs))\b/i.test(f.says || '') && String(f.says).split(/\s+/).length <= 5;
  // a line that names a fix version: say what it claims, never "still open"
  const statedFix = f.kind === 'fixed-version-mismatch' || f.kind === 'says-fixed-but-not-fixed';
  const said = statedFix ? 'says ' + f.key + ' is ' + String(f.says).trim() : f.kind === 'says-tracked-but-closed-unfixed' ? 'points to ' + f.key + ' as work still in progress' : listed ? 'lists ' + f.key + ' under \u201c' + String(f.says).trim() + '\u201d' : 'describes ' + f.key + ' as still open';
  const jira = f.kind === 'says-tracked-but-closed-unfixed' ? fc.reply || fc.line : f.kind === 'fixed-version-mismatch' ? 'Jira lists the fix in ' + String(f.jira).replace(/^fixed in /, '') + '.' : 'Jira shows it ' + f.jira + '.';
  // fc.line is for the agent; fc.reply (when set) is the same point said to the customer
  const tail = f.kind === 'says-tracked-but-closed-unfixed' ? NOFIX_TAIL[noFixWhy((f.ticket || {}).resolution)] : ' ' + (fc.reply || fc.line);
  // a customer who still needs the workaround should not read "out of date" first: say what changed, then what applies to them
  if (f.kind === 'says-tracked-but-closed-unfixed') return 'A correction to ' + art + ': it ' + said + ', but that is out of date. ' + jira + tail;
  return 'An update to ' + art + ': it ' + said + ', but ' + jira + tail;
}

const STATUS_WORDS = { 'has-fix': 'Already fixed for this customer', 'needs-upgrade': 'Still affected', 'check-rollout': 'Resolved, no release named', 'unknown': '' };
/** Short internal note for the request when a reply linked an article with a stale line. */
export function internalNote({ title, url, f, cv, sentence }) {
  const fc = forCustomer(f, cv);
  return 'Driftcheck: the article "' + String(title || url).replace(/^["“”']+|["“”']+$/g, '').replace(/"/g, '\u201d') + '" linked on this request says "' + String(sentence || f.says).slice(0, 220) + '". ' +
    (f.kind === 'says-tracked-but-closed-unfixed' ? fc.line : 'Jira: ' + f.key + ' ' + f.jira + '.') + (cv && f.kind !== 'says-tracked-but-closed-unfixed' ? ' ' + (STATUS_WORDS[fc.status] ? STATUS_WORDS[fc.status] + ': ' : '') + fc.line : '') +
    ' Open the Driftcheck panel on this request to send a correction or fix the article.';
}
