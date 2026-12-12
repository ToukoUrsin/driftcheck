// Space scans inside a Forge invocation: check pages for a fixed time budget, then say plainly how many pages were checked
// of how many, and where the next call starts. Pure (fetch, check and clock are passed in), so it is tested without Forge.

/** Run fn over items, n at a time, in order; start no new item once budgetMs has passed. Returns how many items ran
 *  (always a prefix of items, so the caller knows where to continue). */
export async function budgetedPool(items, n, fn, { budgetMs = Infinity, now = Date.now, t0 = now() } = {}) {
  let next = 0;
  const worker = async () => {
    while (next < items.length && now() - t0 < budgetMs) { const i = next++; await fn(items[i], i); }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(n, items.length)) }, worker));
  return next;
}

/**
 * Page through a space from position from: fetchBatch(start, size) -> { pages, total } (total: pages in the space, or null when
 * the search doesn't say), check(page) -> a result to keep, or null. Stops when the budget is spent, the space ends, or limit pages ran.
 * Returns { from, next, checked, total, done, results }: next is where the following call starts.
 */
export async function scanPages({ fetchBatch, check, from = 0, budgetMs = 14000, batch = 25, concurrency = 4, limit = Infinity, now = Date.now }) {
  const t0 = now();
  from = Math.max(0, from | 0);
  let at = from, total = null, end = false;
  const results = [];
  while (at - from < limit && now() - t0 < budgetMs) {
    const { pages, total: tt } = await fetchBatch(at, Math.min(batch, limit - (at - from)));
    if (tt != null) total = tt;
    if (!pages.length) { end = true; break; }
    const ran = await budgetedPool(pages, concurrency, async (p) => { const r = await check(p); if (r) results.push(r); }, { budgetMs, now, t0 });
    at += ran;
    if (ran < pages.length) break;
    if (pages.length < batch || (total != null && at >= total)) { end = true; break; }
  }
  const done = end || (total != null && at >= total);
  return { from, next: at, checked: at - from, total: total != null ? total : done ? at : null, done, results };
}

/** One plain sentence on coverage: how many pages this call checked of how many, and how to check the rest. */
export function coverageLine(spaceKey, r) {
  const total = r.total;
  const range = r.checked ? 'pages ' + (r.from + 1) + '\u2013' + r.next : 'no pages';
  if (r.done && r.from === 0) return 'Checked all ' + r.checked + (r.checked === 1 ? ' page' : ' pages') + ' in ' + spaceKey + '.';
  if (r.done) return 'Checked ' + range + ' of ' + (total ?? r.next) + ' in ' + spaceKey + ' (most recently edited first); that is the end of the space.';
  const left = total != null ? total - r.next : null;
  return 'Checked ' + range + ' of ' + (total != null ? total : 'more than ' + r.next) + ' in ' + spaceKey + ' (most recently edited first), as many as fit in one call. ' +
    (left != null ? left + (left === 1 ? ' page is' : ' pages are') : 'The rest are') + ' not checked yet: scan ' + spaceKey + ' again with startAt ' + r.next +
    ' to continue, or use "Fix a whole space" on the Driftcheck page in Confluence to check every page.';
}
