// Held-out set D: sentences from Atlassian's knowledge base as it lives today on support.atlassian.com (crawled 2026-12-10
// from its kb.xml sitemaps: every article whose body cites a work item on jira.atlassian.com), none of which appear in the
// earlier confluence.atlassian.com corpus (dev, A, B, C). Units: every sentence that cites a key, plus every key-less sentence
// that points back at the single key cited just before it ("Since the bug has not been fixed yet"). Tickets fetched the same day.
// Usage: node bench/support-set.mjs CRAWL.json OLD_DATADIR OUTDIR [n=400] [seed=20261210]
import fs from 'node:fs';
import { keyedSentences, storageToBlocks } from '../core/kbtext.js';
const [CRAWL, OLD, OUT, N = '400', SEED = '20261210'] = process.argv.slice(2);
fs.mkdirSync(OUT, { recursive: true });
const PROJ = ['JRASERVER','JSWSERVER','JSDSERVER','CONFSERVER','BSERV','BAM','CWD','JRACLOUD','CONFCLOUD','JSDCLOUD','JSWCLOUD'];
const KRE = new RegExp('\\b(' + PROJ.join('|') + ')-\\d+\\b', 'g');
const norm = (s) => (s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
// every sentence of every page in the earlier corpus (not only keyed ones): nothing seen before may enter set D
const seen = new Set();
for (const p of JSON.parse(fs.readFileSync(OLD + '/pages.json', 'utf8'))) for (const b of storageToBlocks(p.storage)) seen.add(norm(b.text)), b.text.split(/(?<=[.!?])\s+/).forEach((x) => seen.add(norm(x)));
const crawl = JSON.parse(fs.readFileSync(CRAWL, 'utf8'));
const strip = (h) => h.replace(/<(script|style|noscript|svg)\b[\s\S]*?<\/\1>/gi, ' ');
const pages = []; const units = [];
for (const c of crawl) {
  const url = c.final || c.url; const id = 'S' + url.replace(/\/$/, '').split('/').pop().slice(0, 120);
  const storage = strip('<div ' + c.body);
  const space = /\/[^/]*cloud[^/]*\//i.test(new URL(url).pathname) ? 'CLOUDKB' : 'SUPPORTKB';
  const title = (c.title || '').replace(/&amp;/g, '&').replace(/&#x27;|&#39;/g, "'").replace(/&quot;/g, '"').replace(/\s*\|.*$/, '').trim();
  pages.push({ id, title, space, url, edited: (c.modified || c.lastmod || '').slice(0, 10), storage });
  keyedSentences(storage, KRE, { follow: true }).forEach((u, i) => {
    if (seen.has(norm(u.sentence))) return;
    units.push({ uid: id + ':' + i, pid: id, page: { title, space, spaceName: 'Atlassian Support knowledge base (support.atlassian.com)', url, lastEdited: (c.modified || c.lastmod || '').slice(0, 10) }, heading: u.heading, before: u.inherited ? u.from : u.prev, sentence: u.sentence, after: u.inherited ? '' : u.next, keys: u.keys, inherited: !!u.inherited });
  });
}
// one unit per distinct sentence text
const byText = new Map(); for (const u of units) if (!byText.has(norm(u.sentence))) byText.set(norm(u.sentence), u);
const uniq = [...byText.values()];
// tickets
const keys = [...new Set(uniq.flatMap((u) => u.keys))];
const fields = 'summary,status,resolution,fixVersions,versions,resolutiondate,issuetype,updated,created';
const UA = { 'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36', Accept: 'application/json' };
const get = async (u) => { for (let i = 0; i < 4; i++) { try { const r = await fetch(u, { headers: UA }); if (r.ok) return await r.json(); if (r.status === 400 || r.status === 404) return null; } catch {} await new Promise((s) => setTimeout(s, 2000 * (i + 1))); } return null; };
const issues = {};
for (let i = 0; i < keys.length; i += 80) {
  const chunk = keys.slice(i, i + 80);
  const j = await get('https://jira.atlassian.com/rest/api/2/search?maxResults=100&fields=' + fields + '&jql=' + encodeURIComponent('key in (' + chunk.join(',') + ')'));
  if (j && j.issues) for (const x of j.issues) issues[x.key] = x;
  else for (const k of chunk) { const one = await get('https://jira.atlassian.com/rest/api/2/issue/' + k + '?fields=' + fields); if (one) issues[one.key] = one; }
}
// moved keys come back under their new key: index them under the cited one too
for (const k of keys) if (!issues[k]) { const one = await get('https://jira.atlassian.com/rest/api/2/issue/' + k + '?fields=' + fields); if (one) issues[k] = one; }
const tk = (k) => { const x = issues[k]; if (!x) return { key: k, missing: true }; const f = x.fields; return { key: k, summary: f.summary, type: f.issuetype?.name, status: f.status?.name, resolution: f.resolution?.name || null, resolved: f.resolutiondate ? f.resolutiondate.slice(0, 10) : null, fixVersions: (f.fixVersions || []).map((v) => v.name + (v.releaseDate ? ' (' + v.releaseDate + ')' : '')), affectsVersions: (f.versions || []).map((v) => v.name), created: (f.created || '').slice(0, 10) }; };
// eligible: cites at least one resolved ticket (an unresolved-only sentence cannot be stale in the sense measured here)
const elig = uniq.filter((u) => u.keys.some((k) => issues[k]?.fields?.resolution));
let s = +SEED; const rnd = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
const idx = elig.map((_, i) => i); for (let i = idx.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [idx[i], idx[j]] = [idx[j], idx[i]]; }
const pick = idx.slice(0, +N).sort((a, b) => a - b).map((i, n) => { const u = elig[i]; const { keys: ks, pid, ...rest } = u; return { n: n + 1, ...rest, tickets: ks.map(tk) }; });
fs.writeFileSync(OUT + '/units.jsonl', pick.map((x) => JSON.stringify(x)).join('\n') + '\n');
const used = new Set(pick.map((u) => u.uid.split(':')[0]));
fs.writeFileSync(OUT + '/pages.json', JSON.stringify(pages.filter((p) => used.has(p.id))));
fs.writeFileSync(OUT + '/issues.json', JSON.stringify(issues));
const st = { articles: crawl.length, units_all: units.length, distinct_sentences: uniq.length, inherited_units: uniq.filter((u) => u.inherited).length, keys: keys.length, tickets_fetched: Object.keys(issues).length, eligible: elig.length, sampled: pick.length, sampled_inherited: pick.filter((u) => u.inherited).length, seed: +SEED };
fs.writeFileSync(OUT + '/stats.json', JSON.stringify(st, null, 1)); console.log(JSON.stringify(st));
