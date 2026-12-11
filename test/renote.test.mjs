// A page fixed by Driftcheck must check clean afterwards (no second note on the next sweep). Run: node --test test/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { checkKb } from '../core/kbcheck.js';
import { fixedInNote } from '../core/kb.js';
import { applyNotes } from '../src/lib/kbservice.js';

// CWD-1283 as jira.atlassian.com returned it on 6 Dec 2026 (fields the check reads)
const T = { 'CWD-1283': {"key":"CWD-1283","fields":{"summary":"Provide event-driven updates for Crowd-integrated applications.","status":{"name":"Closed","statusCategory":{"key":"done"}},"resolution":{"name":"Fixed"},"resolutiondate":"2011-08-24T03:32:28.000+0000","fixVersions":[{"name":"2.4","releaseDate":"2012-01-03"}]}} };
const getTickets = async (keys) => Object.fromEntries(keys.filter((k) => T[k]).map((k) => [k, T[k]]));
const PAGE = '<h2>Application Caching</h2><p>The Crowd development team has opened an improvement request (<a href="https://jira.atlassian.com/browse/CWD-1283">CWD-1283</a>) for this issue. Please vote on this issue and add it to your JIRA watch list for future updates.</p><p>Other text.</p>';

test('after its fixed-in notes are added, a page checks clean', async () => {
  const run = (storage) => checkKb({ storage, title: 'Application Caching', space: 'CROWD', projects: ['CWD'], getTickets });
  const a = await run(PAGE);
  assert.equal(a.findings.length, 2); // the keyed line and the "Please vote" line that points back at it
  const rows = a.findings.map(({ unit: u, f }) => ({ keys: [f.key], context: u.sentence, result: { note: fixedInNote(f), jira: f.jira } }));
  const { storage, applied, covered } = applyNotes(PAGE, rows);
  assert.equal(applied.length + covered.length, 2); // the second line is covered by the first one's note
  assert.equal(storage.split('Update (Driftcheck').length - 1, 1); // one note under the paragraph covers both lines
  const b = await run(storage);
  assert.equal(b.findings.length, 0);
});
