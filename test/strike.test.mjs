// The stale sentence is struck through under its note, so a fixed article no longer contradicts itself. Run: node --test test/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyNotes } from '../src/lib/kbservice.js';
import { keyedSentences } from '../core/kbtext.js';
import { customerVersion, forCustomer } from '../core/support.js';
import { parseVer } from '../core/kb.js';

const page = '<h2>Cause</h2><p>This behavior is tracked in the following bug ticket: <a href="y">JRASERVER-62072</a> - Database connectivity issue causes scheduled jobs to break</p>'
  + '<h2>Solution</h2><p>Since the bug has not been fixed yet, the only way to ensure that the Mail Queue Service can be scheduled again is to re-start the Jira application by following the steps below:</p><ol><li>Stop Jira</li></ol>'
  + '<h2>Related</h2><ul><li><a href="y">JRASERVER-62072</a> Database connectivity issue causes scheduled jobs to break</li></ul>';
const note = 'Update (Driftcheck, 2026-12-11): Jira shows JRASERVER-62072 fixed in 9.4.18, 9.11.0.';
const row = (context, says) => ({ keys: ['JRASERVER-62072'], context, result: { note, says, jira: 'fixed in 9.4.18, 9.11.0' } });
const solution = row('Since the bug has not been fixed yet, the only way to ensure that the Mail Queue Service can be scheduled again is to re-start the Jira application by following the steps below:', 'not been fixed');
const bullet = row('JRASERVER-62072 Database connectivity issue causes scheduled jobs to break', 'related');

test('the stale sentence is struck and its note says why', () => {
  const { storage: s } = applyNotes(page, [solution], 'note');
  assert.match(s, /<s>Since the bug has not been fixed yet,[^<]*<\/s>/);
  assert.match(s, /Update \(Driftcheck, 2026-12-11\): the struck sentence above is out of date\. Jira shows JRASERVER-62072/);
  assert.ok(s.indexOf('<s>') < s.indexOf('the struck sentence'), 'note under the struck line');
});
test('a list bullet about an already-noted bug gets no second note', () => {
  const { storage: s, applied } = applyNotes(page, [bullet, solution], 'note');
  assert.equal((s.match(/Update \(Driftcheck/g) || []).length, 1);
  assert.equal(applied.length, 1);
  assert.ok(s.indexOf('Update (Driftcheck') < s.indexOf('<h2>Related</h2>'), 'the note went to the struck sentence, not the bullet');
});
test('struck text is not read as a claim again', () => {
  const { storage: s } = applyNotes(page, [solution], 'note');
  const units = keyedSentences(s, /JRASERVER-\d+/g, { follow: true });
  assert.ok(!units.some((u) => /has not been fixed yet/.test(u.sentence)));
});
test('a Jira Data Center release answers for JSM work items (Jira 9.12.3 ships with JSM 5.12.3)', () => {
  const f = (key, vers) => ({ kind: 'says-open-but-fixed', key, jira: 'fixed', ticket: { state: 'fixed', resolution: 'Fixed', fixVersions: vers.map((n) => ({ name: n, ver: parseVer(n) })) } });
  const cv = customerVersion('We run Jira Data Center 9.12.3');
  assert.equal(forCustomer(f('JSDSERVER-13967', ['5.12.2']), cv).status, 'has-fix');
  assert.equal(forCustomer(f('JSDSERVER-12620', ['5.12.12', '5.17.0']), cv).status, 'needs-upgrade');
  assert.equal(forCustomer(f('JSDSERVER-1', ['4.13.5']), customerVersion('Jira 8.13.0')).status, 'needs-upgrade');
  assert.equal(forCustomer(f('JRASERVER-62072', ['9.4.18', '9.11.0']), customerVersion('JSM 5.12.3')).status, 'has-fix');
});
test('a fix version of a separate component is not compared with the customer release', () => {
  const f = (key, vers) => ({ kind: 'says-open-but-fixed', key, jira: 'fixed', ticket: { state: 'fixed', resolution: 'Fixed', fixVersions: vers.map((n) => ({ name: n, ver: parseVer(n) })) } });
  const r = forCustomer(f('JSDSERVER-11909', ['Discovery 3.1.9']), customerVersion('Jira Service Management 4.20.10'));
  assert.equal(r.status, 'unknown');
  assert.match(r.line, /separate component/);
  // a product-named release of the work item's own product still counts
  assert.equal(forCustomer(f('JSDSERVER-1', ['Jira Service Management 5.12.2']), customerVersion('JSM 5.12.3')).status, 'has-fix');
});
test('a no-fix Bitbucket bug for a customer who named only Jira says the product differs', () => {
  const f = { kind: 'says-tracked-but-closed-unfixed', key: 'BSERV-3461', jira: "closed: Won't Fix", ticket: { state: 'closed', resolution: "Won't Fix", fixVersions: [] } };
  const r = forCustomer(f, customerVersion('Jira Software Data Center 8.20.10'));
  assert.equal(r.status, 'no-fix-coming');
  assert.match(r.line, /not a Bitbucket release/);
  assert.doesNotMatch(forCustomer(f, customerVersion('Bitbucket 8.9.1')).line, /not a Bitbucket release/);
});
