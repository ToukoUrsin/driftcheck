import test from 'node:test';
import assert from 'node:assert/strict';
import { rewriteLine, applyNotes, noteSummary } from '../src/lib/kbservice.js';
import { checkKb } from '../core/kbcheck.js';

const KEY = 'JRASERVER-45878';
const PAGE = '<p>To use the values from the CSV, map the column.</p><h2>Known Issues</h2><p>Issues importing cascading select fields</p><p>This is an open issue being tracked at <a href="https://jira.atlassian.com/browse/' + KEY + '">' + KEY + '</a> .</p>';
const ISSUE = { key: KEY, fields: { summary: 'CSV importer cannot import cascading select values', status: { name: 'Closed' }, resolution: { name: 'Fixed' }, resolutiondate: '2022-07-21T10:00:00.000+0000', fixVersions: [{ name: '9.1.0', releaseDate: '2022-07-20' }], versions: [], issuetype: { name: 'Bug' } } };
const getTickets = async (keys) => Object.fromEntries(keys.filter((k) => k === KEY).map((k) => [k, ISSUE]));
const rowsOf = (findings) => findings.map(({ unit: u, f }) => ({ keys: [f.key], context: u.sentence, issue: { url: 'https://jira.atlassian.com/browse/' + f.key, summary: ISSUE.fields.summary }, result: { key: f.key, says: f.says, kind: f.kind, jira: f.jira, applies: f.applies, note: 'Update (Driftcheck, 2026-12-07): ' + f.key + ' is ' + f.jira + ' on Jira.' } }));

test('rewrite replaces the stale line with what Jira says, and a re-check finds nothing (no note involved)', async () => {
  const r = await checkKb({ storage: PAGE, title: 'Commonly asked CSV questions', space: 'JIRAKB', projects: ['JRASERVER'], getTickets });
  assert.equal(r.findings.length, 1);
  const out = rewriteLine(PAGE, rowsOf(r.findings)[0]);
  assert.ok(out, 'rewritten');
  assert.ok(!out.includes('open issue being tracked'));
  assert.ok(out.includes(KEY + '</a> (CSV importer cannot import cascading select values) was fixed in 9.1.0'));
  assert.ok(!out.includes('Update (Driftcheck'));
  const r2 = await checkKb({ storage: out, title: 'Commonly asked CSV questions', space: 'JIRAKB', projects: ['JRASERVER'], getTickets });
  assert.equal(r2.findings.length, 0);
});

test('a long sentence or a list lead-in gets a note instead of a rewrite', () => {
  const row = { keys: [KEY], context: 'Due to the bug tracked in ' + KEY + ' , some projects might fail to be created and end up in an inconsistent state, and the following will happen:', issue: {}, result: { key: KEY, says: 'tracked in', kind: 'says-open-but-fixed', jira: 'fixed in 9.1.0', note: 'n' } };
  assert.equal(rewriteLine('<p>' + row.context + '</p>', row), null);
  const a = applyNotes('<p>' + row.context + '</p>', [row], 'rewrite');
  assert.match(a.applied[0].how, /^(noted|struck)$/);
  assert.match(noteSummary(a.applied), /added a fixed-in note/);
});
