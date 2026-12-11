import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addNote, noteSummary } from '../src/lib/kbservice.js';

const page = '<ac:structured-macro ac:name="note"><ac:rich-text-body><p>Imported from Atlassian: <a href="x">Mail queue piling up due to the bug JRASERVER-62072</a>.</p></ac:rich-text-body></ac:structured-macro>'
  + '<h2>Cause</h2><p>This behavior is tracked in the following bug ticket: <a href="y">JRASERVER-62072</a> - Database connectivity issue causes scheduled jobs to break</p>'
  + '<h2>Solution</h2><p>Since the bug has not been fixed yet, the only way to ensure that the Mail Queue Service can be scheduled again is to re-start the Jira application by following the steps below:</p><ol><li>Stop Jira</li></ol>';
const row = (context) => ({ keys: ['JRASERVER-62072'], context, result: { note: 'Update (Driftcheck, 2026-12-11): JRASERVER-62072 is fixed in 9.4.18.', jira: 'fixed in 9.4.18' } });

test('a line that only points back to the bug gets its note under that line, not in the banner that names the key', () => {
  const s = addNote(page, row('Since the bug has not been fixed yet, the only way to ensure that the Mail Queue Service can be scheduled again is to re-start the Jira application by following the steps below:'));
  const note = s.indexOf('Update (Driftcheck');
  assert.ok(note > s.indexOf('<h2>Solution</h2>'), 'note sits under Solution');
  assert.ok(note < s.indexOf('<ol>'), 'right after that paragraph');
});
test('the line that names the key gets its note under it', () => {
  const s = addNote(page, row('This behavior is tracked in the following bug ticket: JRASERVER-62072 - Database connectivity issue causes scheduled jobs to break'));
  const note = s.indexOf('Update (Driftcheck');
  assert.ok(note > s.indexOf('<h2>Cause</h2>') && note < s.indexOf('<h2>Solution</h2>'));
});
test('two notes for one work item are summed up under one name', () => {
  const r = row('x'); const s = noteSummary([{ ...r, how: 'noted' }, { ...r, how: 'noted' }]);
  assert.equal(s, 'added 2 fixed-in notes for JRASERVER-62072 (Jira: fixed in 9.4.18)');
});
