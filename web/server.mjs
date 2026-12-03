// Driftcheck public demo: a static page plus one live endpoint that checks a public Apache
// Confluence page (cwiki.apache.org) against Apache Jira (issues.apache.org) with the same core
// the Forge app runs. No auth, no storage, no LLM. Falls back to cached results if upstream is slow.
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractClaims, versionFromTitle } from '../core/extract.js';
import { normIssue, check, vnorm } from '../core/compare.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const PUB = path.join(here, 'public');
const CW = 'https://cwiki.apache.org/confluence/rest/api';
const JIRA = 'https://issues.apache.org/jira';
const FIELDS = 'summary,status,resolution,resolutiondate,fixVersions,assignee,duedate,statuscategorychangedate,subtasks';
const UA = { 'User-Agent': 'driftcheck-demo (public data)', Accept: 'application/json' };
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

const hits = new Map();
function limited(ip) {
  const now = Date.now(); const a = (hits.get(ip) || []).filter((t) => now - t < 60000); a.push(now); hits.set(ip, a);
  if (hits.size > 5000) hits.clear();
  return a.length > 200;
}

const send = (res, code, body, type = 'application/json', extra = {}) => { res.writeHead(code, { 'Content-Type': type, 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', ...extra }); res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body)); };

http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  try {
    if (u.pathname === '/healthz') return send(res, 200, 'ok', 'text/plain');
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
    if (f === '/privacy' || f === '/terms' || f === '/evidence') f += '.html';
    const full = path.join(PUB, f);
    if (!full.startsWith(PUB)) return send(res, 404, 'Not found', 'text/plain');
    const data = await fs.readFile(full);
    const ext = path.extname(full);
    return send(res, 200, data, TYPES[ext] || 'application/octet-stream', { 'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=86400' });
  } catch (e) {
    if (e.code === 'ENOENT' || e.code === 'EISDIR') return send(res, 404, 'Not found', 'text/plain');
    return send(res, 500, { error: 'Something broke on our side.' });
  }
}).listen(process.env.PORT || 8080, '0.0.0.0');
