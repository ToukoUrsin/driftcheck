// Driftcheck public demo: a static page plus one live endpoint that checks a public Apache
// Confluence page (cwiki.apache.org) against Apache Jira (issues.apache.org) with the same core
// the Forge app runs. No auth, no storage, no LLM. Falls back to cached results if upstream is slow.
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractClaims, versionFromTitle } from '../core/extract.js';
import { normIssue, check, vnorm } from '../core/compare.js';
import { checkKb, PUBLIC_PROJECTS } from '../core/kbcheck.js';
import { fixedInNote, parseVer, ticketState } from '../core/kb.js';
import { customerVersion, forCustomer, replyText, releaseFor } from '../core/support.js';
const NOT_FOUND = '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Not found · Driftcheck</title><link rel="stylesheet" href="/style.css"><main style="padding:4rem 1.5rem;max-width:40rem;margin:auto"><h1>Nothing at this address</h1><p><a href="/">Driftcheck home</a> · <a href="/#try">check an Atlassian article</a> · <a href="/wall">the wall</a></p></main>';

const here = path.dirname(fileURLToPath(import.meta.url));
const PUB = path.join(here, 'public');
const CW = 'https://cwiki.apache.org/confluence/rest/api';
const JIRA = 'https://issues.apache.org/jira';
const FIELDS = 'summary,status,resolution,resolutiondate,fixVersions,assignee,duedate,statuscategorychangedate,subtasks';
// Accept-Language: en, so public Jira answers with English resolution and status names (anonymous calls are otherwise localized)
const UA = { 'User-Agent': 'driftcheck-demo (public data)', Accept: 'application/json', 'Accept-Language': 'en' };
const featured = JSON.parse(await fs.readFile(path.join(PUB, 'featured.json'), 'utf8'));
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.woff2': 'font/woff2', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8' };

async function get(url, ms = 7000) {
  const ac = new AbortController(); const t = setTimeout(() => ac.abort(), ms);
  try { const r = await fetch(url, { headers: UA, signal: ac.signal }); if (!r.ok) { const e = new Error('upstream ' + r.status); e.status = r.status; throw e; } return await r.json(); }
  finally { clearTimeout(t); }
}

let projects = null;
async function projectKeys() {
  if (projects) return projects;
  try { projects = new Set((await get(JIRA + '/rest/api/2/project', 8000)).map((p) => p.key)); }
  catch (e) { return new Set(['KAFKA', 'FLINK', 'SPARK', 'HADOOP', 'HIVE', 'HBASE', 'CASSANDRA', 'ZOOKEEPER', 'AIRFLOW', 'BEAM', 'ARROW', 'IGNITE', 'CAMEL', 'SOLR', 'LUCENE']); }
  return projects;
}

/** Accepts a numeric page id, a viewpage.action?pageId= URL, or a /display/SPACE/Title URL on cwiki.apache.org. */
async function resolvePage(input) {
  let s = String(input || '').trim();
  if (/^cwiki\.apache\.org\//i.test(s)) s = 'https://' + s;
  // viewpage.action?spaceKey=KAFKA&title=Some+Title
  try { const uu = new URL(s); const sk = uu.searchParams.get('spaceKey'), ti = uu.searchParams.get('title'); if (/(^|\.)cwiki\.apache\.org$/i.test(uu.hostname) && sk && ti && !uu.searchParams.get('pageId')) s = 'https://cwiki.apache.org/confluence/display/' + sk + '/' + encodeURIComponent(ti); } catch (e) {}
  if (!s) { const e = new Error('Paste a cwiki.apache.org page link or a numeric page id.'); e.status = 400; throw e; }
  // Short links (cwiki.apache.org/confluence/x/AJO8Aw, or the tinyurl.action they redirect to) encode the page id
  // as little-endian base64, so they resolve without a request.
  const tiny = s.match(/^https?:\/\/cwiki\.apache\.org\/confluence\/(?:x\/|pages\/tinyurl\.action\?urlIdentifier=)([A-Za-z0-9_-]+)/);
  if (tiny) {
    const b = Buffer.from(tiny[1].replace(/-/g, '+').replace(/_/g, '/'), 'base64'); const buf = Buffer.alloc(8); b.copy(buf, 0, 0, Math.min(8, b.length));
    const n = buf.readBigUInt64LE(0); if (n > 0n) return String(n);
  }
  if (/^https?:\/\//.test(s) && !/^https?:\/\/cwiki\.apache\.org\//.test(s)) { const e = new Error('Only pages on cwiki.apache.org can be checked here. Install the app to check your own Confluence.'); e.status = 400; throw e; }
  let id = /^\d{3,12}$/.test(s) ? s : (s.match(/[?&]pageId=(\d{3,12})/) || [])[1];
  if (!id && /^https?:\/\/cwiki\.apache\.org\//.test(s)) {
    const m = s.match(/\/display\/([A-Za-z0-9]+)\/([^?#]+)/) || s.match(/\/spaces\/([A-Za-z0-9]+)\/pages\/(\d+)/);
    if (m && /^\d+$/.test(m[2])) id = m[2];
    else if (m) {
      const title = decodeURIComponent(m[2].replace(/\+/g, ' '));
      for (const space of [...new Set([m[1], m[1].toUpperCase()])]) {
        try { const j = await get(CW + '/content?spaceKey=' + encodeURIComponent(space) + '&title=' + encodeURIComponent(title) + '&type=page'); id = j.results?.[0]?.id; }
        catch (e) { if (e.status !== 404 && e.status !== 400) throw e; }
        if (id) break;
      }
      if (!id) { const e = new Error('No public page called “' + title.slice(0, 80) + '” in space ' + m[1] + ' on cwiki.apache.org. Space keys are case-sensitive; try the page id.'); e.status = 404; throw e; }
    }
  }
  if (!id) { const e = new Error('Paste a cwiki.apache.org page link or a numeric page id.'); e.status = 400; throw e; }
  return id;
}

async function checkLive(id) {
  const p = await get(CW + '/content/' + id + '?expand=body.storage,version,space');
  const storage = p.body?.storage?.value || '';
  const keys = await projectKeys();
  const claims = extractClaims(storage, { title: p.title, titleVersion: versionFromTitle(p.title), projectKeys: keys });
  const want = [...new Set(claims.flatMap((c) => c.keys))].slice(0, 300);
  const raw = {};
  for (let i = 0; i < want.length; i += 100) {
    const chunk = want.slice(i, i + 100);
    const j = await get(JIRA + '/rest/api/2/search?validateQuery=false&maxResults=100&fields=' + FIELDS + '&jql=' + encodeURIComponent('key in (' + chunk.join(',') + ')'), 9000);
    for (const is of j.issues || []) raw[is.key] = normIssue(is, JIRA);
  }
  const versions = await releases(new Set(Object.keys(raw).map((k) => k.split('-')[0])));
  const rows = check(claims, raw, undefined, { versions }).map(({ loc, ...c }) => ({ ...c, issue: c.result.key || c.keys[0] ? slim(raw[c.result.key || c.keys[0]]) : null }));
  return { id: p.id, title: p.title, space: p.space?.key, url: 'https://cwiki.apache.org/confluence/pages/viewpage.action?pageId=' + p.id, lastEdited: p.version?.when, checkedAt: new Date().toISOString(), live: true, rows };
}
// Each project's releases (cached an hour), so a page naming a renamed release isn't flagged as serious.
const relCache = new Map();
async function releases(projects) {
  const out = {};
  await Promise.all([...projects].slice(0, 6).map(async (p) => {
    const c = relCache.get(p); if (c && Date.now() - c.t < 3600000) { out[p] = c.v; return; }
    try { const v = new Set((await get(JIRA + '/rest/api/2/project/' + encodeURIComponent(p) + '/versions', 6000)).map((x) => vnorm(x.name))); relCache.set(p, { t: Date.now(), v }); out[p] = v; } catch (e) { /* no release list: version rules fall back */ }
  }));
  return out;
}
const slim = (i) => i && { key: i.key, url: i.url, summary: i.summary, status: i.status, resolution: i.resolution, fixVersions: i.fixVersions.map((v) => v.name) };

// ---------- Atlassian's own docs and KB vs Atlassian's public Jira ----------
const CAC = 'https://confluence.atlassian.com';
const PJ = 'https://jira.atlassian.com';
const KB_FIELDS = 'summary,status,resolution,fixVersions,versions,resolutiondate,issuetype';
async function getHtml(url, ms = 9000) {
  const ac = new AbortController(); const t = setTimeout(() => ac.abort(), ms);
  try { const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (driftcheck-demo; public data)' }, signal: ac.signal, redirect: 'follow' }); if (!r.ok) { const e = new Error('upstream ' + r.status); e.status = r.status; throw e; } return { url: r.url, text: await r.text() }; }
  finally { clearTimeout(t); }
}
async function publicTickets(keys) {
  const out = {};
  for (let i = 0; i < keys.length; i += 50) {
    const chunk = keys.slice(i, i + 50);
    try { const j = await get(PJ + '/rest/api/2/search?maxResults=50&fields=' + KB_FIELDS + '&jql=' + encodeURIComponent('key in (' + chunk.join(',') + ')'), 9000); for (const is of j.issues || []) out[is.key] = is; }
    catch (e) { for (const k of chunk) { try { const is = await get(PJ + '/rest/api/2/issue/' + k + '?fields=' + KB_FIELDS, 6000); out[is.key] = is; } catch (e2) { /* missing or private */ } } }
  }
  return out;
}
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“' };
/** HTML entities in a page title (support.atlassian.com <title>, some API titles) to plain text. */
const deEnt = (s) => String(s || '').replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : +e.slice(1)) : ENT[e.toLowerCase()] ?? m);
const bad = (msg, status = 400) => { const e = new Error(msg); e.status = status; e.user = true; return e; };
/** confluence.atlassian.com page (id, /spaces/KEY/pages/ID, /display/KEY/Title, viewpage.action?pageId=) or a support.atlassian.com article. */
async function kbSource(input) {
  let s = String(input || '').trim();
  if (/^(confluence|support)\.atlassian\.com\//i.test(s)) s = 'https://' + s;
  if (!s) throw bad('Paste a link to an Atlassian doc or KB article (confluence.atlassian.com or support.atlassian.com).');
  let u = null; try { u = new URL(s); } catch (e) { /* not a URL */ }
  if (u && /(^|\.)support\.atlassian\.com$/i.test(u.hostname)) return { kind: 'support', url: u.origin + u.pathname };
  let id = /^\d{4,12}$/.test(s) ? s : null, slugRef = null;
  if (u && /(^|\.)confluence\.atlassian\.com$/i.test(u.hostname)) {
    id = u.searchParams.get('pageId') || (u.pathname.match(/\/pages\/(\d+)/) || [])[1] || (u.pathname.match(/-(\d{1,12})\.html$/) || [])[1] || null;
    const d = u.pathname.match(/\/display\/([A-Za-z0-9]+)\/([^/?#]+)/);
    const old = u.pathname.match(/^\/([A-Za-z0-9]+)\/([a-z0-9-]+?)-(\d{1,12})\.html$/i);
    if (old && id === old[3]) { slugRef = { space: old[1].toUpperCase(), slug: old[2].toLowerCase() }; }
    // any other doc link: read the page id from the page itself
    if (!id && !d) { const live = await getHtml(u.href).catch(() => null); id = (live && /ajs-page-id" content="(\d+)"/.exec(live.text) || [])[1] || null; }
    if (!id && d) { const j = await get(CAC + '/rest/api/content?type=page&spaceKey=' + encodeURIComponent(d[1]) + '&title=' + encodeURIComponent(decodeURIComponent(d[2].replace(/\+/g, ' ')))); id = j.results?.[0]?.id; if (!id) throw bad('No public page with that title in space ' + d[1] + '.', 404); }
  } else if (u) throw bad('Only Atlassian docs and KB links work here (confluence.atlassian.com, support.atlassian.com). Install the app to check your own Confluence.');
  if (!id) throw bad('Paste a link to an Atlassian doc or KB article, or a confluence.atlassian.com page id.');
  return { kind: 'confluence', id, old: slugRef };
}
function articleHtml(html) {
  const m = /<article[^>]*id="maincontent"[^>]*>([\s\S]*?)<\/article>/i.exec(html) || /<main[^>]*>([\s\S]*?)<\/main>/i.exec(html);
  // React splits text nodes with <!-- --> ("Resol<!-- -->ution"): drop comments without a word break
  return (m ? m[1] : html).replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style|noscript|svg)\b[\s\S]*?<\/\1>/gi, ' ');
}
async function checkKbLive(input, customer) {
  const src = await kbSource(input);
  let page;
  if (src.kind === 'confluence') {
    let p = await get(CAC + '/rest/api/content/' + src.id + '?expand=body.storage,version,space', 9000).catch((e) => { if (src.old) return {}; throw e; });
    // old doc links (/adminjiraserver/upgrading-jira-applications-938846925.html): the number is no longer the page id, so find the page by its title in that space
    if (src.old && !/^(page|blogpost)$/.test(p.type || '')) {
      const words = src.old.slug.replace(/-/g, ' ');
      const s = await get(CAC + '/rest/api/content/search?limit=10&cql=' + encodeURIComponent('space="' + src.old.space + '" and type=page and title ~ "' + words.replace(/"/g, '') + '"'), 9000).catch(() => ({}));
      const slug = (t) => deEnt(t).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      const hit = (s.results || []).find((r) => slug(r.title) === src.old.slug);
      if (hit) p = await get(CAC + '/rest/api/content/' + hit.id + '?expand=body.storage,version,space', 9000);
      else throw bad('That old-style doc link no longer opens a page on confluence.atlassian.com. Open it in your browser and paste the link it lands on.', 404);
    }
    if (p.type && !/^(page|blogpost)$/.test(p.type)) throw bad('That number is ' + (p.type === 'attachment' ? 'an attachment (' + deEnt(p.title).slice(0, 60) + ')' : 'a ' + p.type) + ' on confluence.atlassian.com, not an article. Paste the article link from your browser.', 404);
    const storage = p.body?.storage?.value || '';
    const moved = /https:\/\/support\.atlassian\.com\/[^"<\s]+/.exec(storage);
    page = { title: p.title, url: CAC + (p._links?.webui || '/pages/viewpage.action?pageId=' + p.id), space: p.space?.key, lastEdited: (p.version?.when || '').slice(0, 10), storage };
    if (moved && /Page Migrated|has been moved/i.test(storage)) {
      // the article moved: check the live copy, keep the version from the old space
      const live = await getHtml(moved[0].replace(/&amp;/g, '&'));
      page = { ...page, movedTo: live.url, storage: articleHtml(live.text) };
    }
  } else {
    const live = await getHtml(src.url);
    const t = /<title>([^<]+)<\/title>/i.exec(live.text);
    page = { title: (t ? t[1] : src.url).replace(/\s*\|.*$/, '').trim(), url: live.url, space: /cloud/i.test(new URL(live.url).pathname.split('/')[1] || '') ? 'CLOUDKB' : 'SUPPORTKB', lastEdited: ((/itemProp="dateModified" content="([^"]+)"/i.exec(live.text) || [])[1] || '').slice(0, 10) || null, storage: articleHtml(live.text) };
  }
  const { findings, agree, tickets, units } = await checkKb({ storage: page.storage, title: page.title, space: page.space, projects: PUBLIC_PROJECTS, getTickets: publicTickets });
  const tk = (k) => { const t = tickets[k]; return t ? { key: k, url: PJ + '/browse/' + k, summary: t.fields.summary, status: t.fields.status?.name, resolution: ticketState(t).resolution, fixVersions: (t.fields.fixVersions || []).map((v) => v.name), resolved: (t.fields.resolutiondate || '').slice(0, 10) || null } : { key: k, url: PJ + '/browse/' + k }; };
  // fixed or not from the resolution id / status category, not from the (possibly localized) resolution name
  const isFixed = (k) => ticketState(tickets[k]).state === 'fixed';
  const cv = customer ? customerVersion(customer) || customerVersion('version ' + customer) : null;
  return {
    customerVersion: cv ? cv.label : null, customerAsked: customer || null, releaseUnread: !!customer && !cv,
    title: deEnt(deEnt(page.title)), url: page.url, space: page.space, lastEdited: page.lastEdited || null, movedTo: page.movedTo || null, checkedAt: new Date().toISOString(),
    cited: [...new Set(units.flatMap((u) => u.keys))].length,
    // one card per work item: a later line about the same bug ("not fixed yet") is shown on the same card
    findings: findings.map(({ unit, f }) => ({ key: f.key, kind: f.kind, listed: f.listed || false, severity: f.severity, says: f.says, jira: f.jira, why: f.why, applies: f.applies, note: fixedInNote(f), customer: cv ? { ...forCustomer(f, cv), release: releaseFor(f, cv)?.label || null } : null, reply: replyText({ title: deEnt(deEnt(page.title)), f, cv }), sentence: unit.sentence, before: (unit.prev || '').slice(-220), heading: unit.heading, ticket: tk(f.key) }))
      .reduce((gs, x) => { const g = gs.find((y) => y.key === x.key); if (g) (g.also = g.also || []).push({ says: x.says, sentence: x.sentence, before: x.before, heading: x.heading }); else gs.push(x); return gs; }, []),
    agree: agree.map(({ unit, key, why, versions }) => ({ key, sentence: unit.sentence, why, versions: versions || null, ticket: tk(key) })),
    // every cited work item, with what Driftcheck made of it, so none goes unaccounted for
    items: [...new Set(units.flatMap((u) => u.keys))].map((k) => ({ ...tk(k), verdict: findings.some(({ f }) => f.key === k) ? 'contradicted' : agree.some((a) => a.key === k) ? (agree.find((a) => a.key === k).why === 'open' ? 'agrees' : 'not-counted') : isFixed(k) ? 'resolved-unread' : 'no-claim' }))
      // a fixed bug the article doesn't contradict still matters to this customer: is their release past the fix?
      .map((t) => { const raw = tickets[t.key]; if (!cv || t.verdict === 'contradicted' || !raw || !isFixed(t.key)) return t;
        const c = forCustomer({ kind: 'says-open-but-fixed', key: t.key, ticket: { state: 'fixed', resolution: t.resolution, resolved: t.resolved, fixVersions: (t.fixVersions || []).map((n) => ({ name: n, ver: parseVer(n) })) } }, cv);
        return c.status === 'check-rollout' ? t : { ...t, customer: { ...c, release: releaseFor({ key: t.key }, cv)?.label || null } }; }),
  };
}

const hits = new Map();
function limited(ip) {
  const now = Date.now(); const a = (hits.get(ip) || []).filter((t) => now - t < 60000); a.push(now); hits.set(ip, a);
  if (hits.size > 5000) hits.clear();
  return a.length > 200;
}

const send = (res, code, body, type = 'application/json', extra = {}) => { res.writeHead(code, { 'Content-Type': type, ...(type === 'application/json' ? { 'Cache-Control': 'no-store' } : {}), 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', ...extra }); res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body)); };

http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  try {
    if (u.pathname === '/healthz') return send(res, 200, 'ok', 'text/plain');
    if (u.pathname === '/api/kb') {
      const ip = String(req.headers['fly-client-ip'] || req.socket.remoteAddress);
      if (limited(ip)) return send(res, 429, { error: 'Too many checks from your address. Wait a minute.' });
      try { return send(res, 200, await checkKbLive(u.searchParams.get('url'), (u.searchParams.get('customer') || '').trim().slice(0, 80) || null)); }
      catch (e) { return send(res, e.user ? e.status : e.status === 404 ? 404 : 502, { error: e.user ? e.message : e.status === 404 ? 'No public page at that address.' : 'Atlassian did not answer in time. Try again in a moment.' }); }
    }
    if (u.pathname === '/api/check') {
      const ip = String(req.headers['fly-client-ip'] || req.socket.remoteAddress);
      if (limited(ip)) return send(res, 429, { error: 'Too many checks from your address. Wait a minute.' });
      let id;
      try { id = await resolvePage(u.searchParams.get('page')); } catch (e) { return send(res, e.status === 400 || e.status === 404 ? e.status : 502, { error: e.status === 400 || (e.status === 404 && !String(e.message).startsWith('upstream')) ? e.message : e.status === 404 ? 'No public page at that address on cwiki.apache.org.' : 'Could not reach cwiki.apache.org. Try again in a moment.' }); }
      try { return send(res, 200, await checkLive(id)); }
      catch (e) {
        const cached = featured.pages.find((p) => p.id === id);
        if (cached) return send(res, 200, { ...cached, live: false, note: 'Apache was slow to answer, so this is the result from ' + featured.checkedAt.slice(0, 10) + '.' });
        return send(res, e.status === 404 ? 404 : 502, { error: e.status === 404 ? 'No public page with that id on cwiki.apache.org.' : 'Apache Confluence or Jira did not answer in time. Try again in a moment.' });
      }
    }
    let f = path.normalize(decodeURIComponent(u.pathname)).replace(/^(\.\.[/\\])+/, '');
    if (f === '/' ) f = '/index.html';
    if (f === '/privacy' || f === '/terms' || f === '/evidence' || f === '/wall' || f === '/apache' || f === '/support') f += '.html';
    const full = path.join(PUB, f);
    if (!full.startsWith(PUB)) return send(res, 404, NOT_FOUND, 'text/html; charset=utf-8');
    const data = await fs.readFile(full);
    const ext = path.extname(full);
    return send(res, 200, data, TYPES[ext] || 'application/octet-stream', { 'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=86400' });
  } catch (e) {
    if (e.code === 'ENOENT' || e.code === 'EISDIR') return send(res, 404, NOT_FOUND, 'text/html; charset=utf-8');
    return send(res, 500, { error: 'Something broke on our side.' });
  }
}).listen(process.env.PORT || 8080, '0.0.0.0');
