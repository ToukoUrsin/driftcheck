// Runs the exact extractor + comparator the Forge app uses over the downloaded Apache corpus.
// Usage: node bench/measure.mjs <dataDir> [today=YYYY-MM-DD] > results.json
import fs from 'node:fs/promises';
import path from 'node:path';
import { extractClaims, versionFromTitle } from '../core/extract.js';
import { normIssue, check, vnorm } from '../core/compare.js';

const dir = process.argv[2] || 'data/apache';
const { fetchedAt, base, issues: raw } = JSON.parse(await fs.readFile(path.join(dir, 'issues.json'), 'utf8'));
const today = process.argv[3] || fetchedAt.slice(0, 10);
const issues = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, normIssue(v, base)]));
const index = JSON.parse(await fs.readFile(path.join(dir, 'index.json'), 'utf8'));
const projectKeys = new Set(['KAFKA', 'FLINK']);
let versions = {};
try { versions = Object.fromEntries(Object.entries(JSON.parse(await fs.readFile(path.join(dir, 'versions.json'), 'utf8')).versions).map(([p, l]) => [p, new Set(l.map(vnorm))])); } catch (e) { /* older data: no release list */ }
const pages = [];
for (const p of index) {
  const rec = JSON.parse(await fs.readFile(path.join(dir, 'pages', p.id + '.json'), 'utf8'));
  const claims = check(extractClaims(rec.storage, { title: rec.title, titleVersion: versionFromTitle(rec.title), projectKeys }), issues, today, { versions });
  pages.push({ id: rec.id, space: rec.space, title: rec.title, url: rec.url, lastEdited: rec.lastEdited, claims: claims.map(({ loc, ...c }) => c) });
}
console.log(JSON.stringify({ today, fetchedAt, pages }));
