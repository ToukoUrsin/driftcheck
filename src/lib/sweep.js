// Pure helpers for "Fix a whole space": the app page drives the loop, one resolver call per page.

/** The cursor in a Confluence v2 "next" link (null when there is no next page). */
export function nextCursor(next) {
  if (!next) return null;
  const m = /[?&]cursor=([^&]+)/.exec(next);
  return m ? decodeURIComponent(m[1]) : null;
}

/** One page's check result, cut down to what the sweep shows and what the bulk note needs. */
export function compactCheck(r) {
  const findings = (r.rows || []).filter((x) => x.result.verdict === 'disagree').map((x) => ({
    id: x.id, key: x.result.key || x.keys[0], kind: x.kind, kb: !!x.kb, fixable: !!x.fixable,
    says: String(x.result.says ?? x.value ?? ''), jira: String(x.result.jira ?? ''), quote: String(x.context || '').slice(0, 300),
    issueUrl: x.issue?.url || null,
  }));
  return { pageId: String(r.pageId), title: r.title, url: r.url, version: r.version, statements: (r.rows || []).filter((x) => x.result.verdict !== 'unknown').length, findings };
}

/** The bug-state findings a fixed-in note can be added for (the bulk action touches nothing else). */
export const noteable = (findings) => (findings || []).filter((f) => f.kb && f.fixable);

/** Running totals for the sweep counters from the per-page results so far. */
export function tally(pages) {
  const done = pages.filter((p) => !p.error);
  const affected = done.filter((p) => p.findings.length);
  const withNotes = done.filter((p) => noteable(p.findings).length);
  return {
    checked: pages.length, errors: pages.length - done.length,
    contradicted: done.reduce((n, p) => n + p.findings.length, 0), affected: affected.length,
    notes: withNotes.reduce((n, p) => n + noteable(p.findings).length, 0), noteArticles: withNotes.length,
  };
}
