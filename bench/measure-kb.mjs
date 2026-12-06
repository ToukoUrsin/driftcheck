// Precision / recall on the blind held-out KB set, for Driftcheck and the one-call model baseline, with bootstrap 95% CIs.
// Usage: node bench/measure-kb.mjs METHOD_OUT.jsonl BASELINE_OUT.jsonl > result.json
import fs from 'node:fs';
const read = (f) => fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map(JSON.parse);
const [M, B, LBL = new URL('./heldout-kb/labels.jsonl', import.meta.url).pathname] = process.argv.slice(2);
const labels = read(LBL);
const meth = new Map(read(M).map((x) => [x.uid, !!x.flag]));
const base = new Map(read(B).filter((x) => x.label !== 'ERROR').map((x) => [x.uid, x.label === 'STALE'])); // last answer per unit wins
const units = labels.filter((l) => l.label !== 'UNSURE');
function score(pred, idx) { let tp = 0, fp = 0, fn = 0; for (const i of idx) { const u = units[i]; const p = pred.get(u.uid); const y = u.label === 'STALE'; if (p && y) tp++; else if (p && !y) fp++; else if (!p && y) fn++; } const P = tp + fp ? tp / (tp + fp) : 0, R = tp + fn ? tp / (tp + fn) : 0; return { tp, fp, fn, precision: P, recall: R, f1: P + R ? 2 * P * R / (P + R) : 0 }; }
let seed = 12345; const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296);
function ci(pred, key) { const all = units.map((_, i) => i); const xs = []; for (let b = 0; b < 2000; b++) { const idx = all.map(() => Math.floor(rnd() * all.length)); xs.push(score(pred, idx)[key]); } xs.sort((a, b) => a - b); return [xs[50], xs[1949]]; }
const all = units.map((_, i) => i);
const out = { scored: units.length, unsure_excluded: labels.length - units.length, stale: units.filter((u) => u.label === 'STALE').length };
for (const [name, pred] of [['driftcheck', meth], ['baseline_one_call', base]]) { const s = score(pred, all); out[name] = { ...s, precision_ci95: ci(pred, 'precision'), recall_ci95: ci(pred, 'recall'), f1_ci95: ci(pred, 'f1') }; }
out.misses = units.filter((u) => u.label === 'STALE' && !meth.get(u.uid)).map((u) => u.uid);
out.false_alarms = units.filter((u) => u.label !== 'STALE' && meth.get(u.uid)).map((u) => u.uid);
console.log(JSON.stringify(out, null, 2));
