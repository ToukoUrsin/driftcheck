// Rovo space scans: page through the space within a time budget and say how many pages were checked of how many.
import test from 'node:test';
import assert from 'node:assert/strict';
import { budgetedPool, scanPages, coverageLine } from '../core/scan.js';

const space = (n) => Array.from({ length: n }, (_, i) => ({ id: String(i + 1) }));
const fetcher = (pages, opts = {}) => async (start, size) => ({ pages: pages.slice(start, start + size), total: opts.noTotal ? null : pages.length });
// a fake clock: every check costs ms
const clock = (ms) => { let t = 0; return { now: () => t, tick: () => { t += ms; } }; };

test('a space smaller than the budget is checked whole, past the old 20-page cap', async () => {
  const c = clock(10);
  const r = await scanPages({ fetchBatch: fetcher(space(130)), check: async (p) => { c.tick(); return p.id === '77' ? p : null; }, budgetMs: 14000, now: c.now });
  assert.equal(r.checked, 130);
  assert.equal(r.total, 130);
  assert.ok(r.done);
  assert.deepEqual(r.results.map((p) => p.id), ['77']);
  assert.equal(coverageLine('ENG', r), 'Checked all 130 pages in ENG.');
});

test('a big space: stops at the budget, says how many of how many, and the next call picks up where it stopped', async () => {
  const pages = space(500);
  const c = clock(1000);
  const seen = [];
  const r = await scanPages({ fetchBatch: fetcher(pages), check: async (p) => { seen.push(p.id); c.tick(); return null; }, budgetMs: 14000, concurrency: 1, now: c.now });
  assert.equal(r.checked, 14);
  assert.equal(r.next, 14);
  assert.equal(r.total, 500);
  assert.ok(!r.done);
  const line = coverageLine('ENG', r);
  assert.match(line, /^Checked pages 1\u201314 of 500 in ENG/);
  assert.match(line, /486 pages are not checked yet: scan ENG again with startAt 14 to continue/);
  const c2 = clock(1000);
  const r2 = await scanPages({ fetchBatch: fetcher(pages), check: async (p) => { seen.push(p.id); c2.tick(); return null; }, from: r.next, budgetMs: 14000, concurrency: 1, now: c2.now });
  assert.equal(r2.from, 14);
  assert.match(coverageLine('ENG', r2), /^Checked pages 15\u201328 of 500/);
  assert.equal(new Set(seen).size, seen.length, 'no page checked twice');
});

test('the last call says it reached the end of the space', async () => {
  const c = clock(1);
  const r = await scanPages({ fetchBatch: fetcher(space(60)), check: async () => { c.tick(); return null; }, from: 50, now: c.now });
  assert.equal(r.checked, 10);
  assert.ok(r.done);
  assert.match(coverageLine('ENG', r), /pages 51\u201360 of 60 in ENG.*end of the space/);
});

test('a search that does not give a total still says the scan is partial', async () => {
  const c = clock(1000);
  const r = await scanPages({ fetchBatch: fetcher(space(100), { noTotal: true }), check: async () => { c.tick(); return null; }, budgetMs: 5000, concurrency: 1, now: c.now });
  assert.equal(r.total, null);
  assert.match(coverageLine('ENG', r), /of more than 5 in ENG.*The rest are not checked yet: scan ENG again with startAt 5/);
});

test('budgetedPool runs a prefix of the items and starts none after the budget', async () => {
  const c = clock(100);
  const ran = [];
  const n = await budgetedPool([1, 2, 3, 4, 5, 6, 7, 8], 2, async (x) => { ran.push(x); c.tick(); }, { budgetMs: 350, now: c.now });
  assert.equal(n, ran.length);
  assert.deepEqual(ran, [1, 2, 3, 4].slice(0, n));
  assert.ok(n < 8);
});
