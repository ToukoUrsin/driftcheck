// A vendor's support KB checked against that vendor's public Jira: every article in the crawl that cites a work item,
// every sentence that states the item's state, judged against Jira fetched today (one GET per key).
// Usage: node bench/vendor-scan.mjs CRAWL.json OUTDIR JIRA_BASE PROJ1,PROJ2 SPACE_LABEL
import fs from 'node:fs';
import { checkKb } from '../core/kbcheck.js';
const [CRAWL, OUT, BASE, PROJS, SPACE = 'VENDORKB'] = process.argv.slice(2); fs.mkdirSync(OUT, { recursive: true });
const crawl = JSON.parse(fs.readFileSync(CRAWL, 'utf8'));
const PROJ = PROJS.split(',');
const fields = 'summary,status,resolution,fixVersions,versions,resolutiondate,issuetype,updated,created';
const UA = { 'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36', Accept: 'application/json' };
const sleep = (ms) => new Promise((s) => setTimeout(s, ms));
const get = async (u) => { for (let i = 0; i < 4; i++) { try { const r = await fetch(u, { headers: UA }); if (r.ok) return await r.json(); if (r.status === 400 || r.status === 401 || r.status === 403 || r.status === 404) return null; } catch {} await sleep(2000 * (i + 1)); } return null; };
const cache = {};
async function getTickets(keys) {
  for (const k of keys) if (!(k in cache)) { cache[k] = await get(BASE + '/rest/api/2/issue/' + k + '?fields=' + fields); await sleep(400); }
  return Object.fromEntries(keys.filter((k) => cache[k]).map((k) => [k, cache[k]]));
}
const strip = (h) => h.replace(/<(script|style|noscript|svg)\b[\s\S]*?<\/\1>/gi, ' ');
const KRE = new RegExp('\\b(' + PROJ.join('|') + ')-\\d+\\b', 'g');
await getTickets([...new Set(crawl.flatMap((c) => c.body.match(KRE) || []))]);
const rows = []; let units = 0, withClaims = 0, agreeN = 0;
for (const c of crawl) {
  const url = c.final || c.url;
  const title = (c.title || '').replace(/&amp;/g, '&').replace(/&#x27;|&#39;/g, "'").replace(/&quot;/g, '"').replace(/\s*\|.*$/, '').trim();
  const r = await checkKb({ storage: strip('<div>' + c.body + '</div>'), title, space: SPACE, projects: PROJ, getTickets });
  units += r.units.length; agreeN += r.agree.length; if (r.findings.length || r.agree.length) withClaims++;
  for (const { unit, f } of r.findings) rows.push({ url, title, lastmod: c.lastmod, heading: unit.heading, before: unit.inherited ? unit.from : unit.prev, sentence: unit.sentence, after: unit.inherited ? '' : unit.next, inherited: !!unit.inherited, key: f.key, kind: f.kind, says: f.says, jira: f.jira, why: f.why, applies: f.applies, ticket: f.ticket && { key: f.ticket.key, summary: f.ticket.summary, status: f.ticket.status, resolution: f.ticket.resolution, resolved: f.ticket.resolved, fixVersions: f.ticket.fixVersions.map((v) => v.name) } });
}
const st = { fetched_at: new Date().toISOString(), jira: BASE, projects: PROJ, articles: crawl.length, sentences_citing_or_pointing_to_a_key: units, articles_with_a_state_claim: withClaims, agree: agreeN, flagged_lines: rows.length, flagged_articles: new Set(rows.map((r) => r.url)).size, kinds: rows.reduce((a, r) => ((a[r.kind] = (a[r.kind] || 0) + 1), a), {}), tickets_readable: Object.values(cache).filter(Boolean).length, tickets_asked: Object.keys(cache).length };
fs.writeFileSync(OUT + '/scan.json', JSON.stringify({ stats: st, rows }, null, 1));
console.log(JSON.stringify(st));
