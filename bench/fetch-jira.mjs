// Fetches the Apache Jira issues referenced by the downloaded pages (issues.apache.org, public REST v2).
// Usage: node bench/fetch-jira.mjs <outDir>
import fs from 'node:fs/promises';
import path from 'node:path';
import { extractClaims, versionFromTitle } from '../core/extract.js';

const out = process.argv[2] || 'data/apache';
const JIRA = 'https://issues.apache.org/jira';
const FIELDS = 'summary,status,resolution,resolutiondate,fixVersions,assignee,duedate,statuscategorychangedate,updated,subtasks,issuetype';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const index = JSON.parse(await fs.readFile(path.join(out, 'index.json'), 'utf8'));
const projectKeys = new Set(['KAFKA', 'FLINK']);
const keys = new Set();
for (const p of index) {
  const rec = JSON.parse(await fs.readFile(path.join(out, 'pages', p.id + '.json'), 'utf8'));
  for (const c of extractClaims(rec.storage, { title: rec.title, titleVersion: versionFromTitle(rec.title), projectKeys })) c.keys.forEach((k) => keys.add(k));
}
const all = [...keys];
const issues = {};
for (let i = 0; i < all.length; i += 100) {
  const chunk = all.slice(i, i + 100);
  const url = JIRA + '/rest/api/2/search?validateQuery=false&maxResults=100&fields=' + FIELDS + '&jql=' + encodeURIComponent('key in (' + chunk.join(',') + ')');
  let j;
  for (let t = 0; t < 4; t++) {
    const r = await fetch(url, { headers: { Accept: 'application/json', 'User-Agent': 'driftcheck-benchmark (public data research)' } });
    if (r.ok) { j = await r.json(); break; }
    await sleep(3000 * (t + 1));
  }
  for (const is of j?.issues || []) issues[is.key] = is;
  process.stderr.write('jira ' + Math.min(i + 100, all.length) + '/' + all.length + '\n');
  await sleep(400);
}
await fs.writeFile(path.join(out, 'issues.json'), JSON.stringify({ fetchedAt: new Date().toISOString(), base: JIRA, issues }));
// Every release each project has, so a page naming a release Jira doesn't have (renamed) is not counted as serious.
const versions = {};
for (const p of projectKeys) {
  const r = await fetch(JIRA + '/rest/api/2/project/' + p + '/versions', { headers: { Accept: 'application/json', 'User-Agent': 'driftcheck-benchmark (public data research)' } });
  if (r.ok) versions[p] = (await r.json()).map((v) => v.name);
}
await fs.writeFile(path.join(out, 'versions.json'), JSON.stringify({ fetchedAt: new Date().toISOString(), versions }));
console.log('keys', all.length, 'found', Object.keys(issues).length);
