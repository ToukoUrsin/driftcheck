// Unit tests for the extractor, comparator and fixer. Run: node --test test/
import test from 'node:test';
import assert from 'node:assert/strict';
import { extractClaims, parseDate, versionFromTitle } from '../core/extract.js';
import { normIssue, check, claimCategory } from '../core/compare.js';
import { applyFix } from '../core/fix.js';

const lz = (t, c) => '<ac:structured-macro ac:name="status" ac:schema-version="1"><ac:parameter ac:name="title">' + t + '</ac:parameter><ac:parameter ac:name="colour">' + c + '</ac:parameter></ac:structured-macro>';
const jm = (k) => '<ac:structured-macro ac:name="jira" ac:schema-version="1"><ac:parameter ac:name="key">' + k + '</ac:parameter></ac:structured-macro>';
const PAGE = '<h2>Status</h2><table><tbody><tr><th>Work item</th><th>Owner</th><th>Status</th><th>Release</th><th>Due</th></tr>' +
  '<tr><td>' + jm('PAY-1') + '</td><td><ac:link><ri:user ri:account-id="u1" /></ac:link></td><td>' + lz('DONE', 'Green') + '</td><td>2.4</td><td><time datetime="2026-12-12" /></td></tr>' +
  '<tr><td>' + jm('PAY-2') + '</td><td><ac:link><ri:user ri:account-id="u1" /></ac:link></td><td>' + lz('IN PROGRESS', 'Blue') + '</td><td>2.4</td><td></td></tr>' +
  '</tbody></table><ul><li><p>PAY-3 (fraud threshold) is done and shipped in 2.4.</p></li><li><p>PAY-4 will be done soon.</p></li></ul>';

const issue = (key, cat, status, fix, extra = {}) => normIssue({ key, fields: { summary: key, status: { name: status, statusCategory: { key: cat } }, resolution: cat === 'done' ? { name: 'Done' } : null, fixVersions: fix ? [{ name: fix }] : [], assignee: { accountId: 'u1', displayName: 'Touko' }, duedate: extra.due || null } }, 'https://x.atlassian.net');

test('extracts table, lozenge, user, time and prose claims', () => {
  const c = extractClaims(PAGE, { projectKeys: new Set(['PAY']) });
  const kinds = c.map((x) => x.keys[0] + ':' + x.kind + ':' + x.source).sort();
  assert.ok(kinds.includes('PAY-1:status:table'));
  assert.ok(kinds.includes('PAY-1:owner:table'));
  assert.ok(kinds.includes('PAY-1:version:table'));
  assert.ok(kinds.includes('PAY-1:date:table'));
  assert.ok(kinds.includes('PAY-3:status:prose'));
  assert.ok(kinds.includes('PAY-3:version:prose'));
  assert.ok(!kinds.some((k) => k.startsWith('PAY-4')), 'future tense is not a claim');
});

test('judges against Jira and fixes the lozenge in place', () => {
  const claims = extractClaims(PAGE, { projectKeys: new Set(['PAY']) });
  const issues = { 'PAY-1': issue('PAY-1', 'indeterminate', 'In Progress', '2.4', { due: '2026-12-19' }), 'PAY-2': issue('PAY-2', 'done', 'Done', '2.4'), 'PAY-3': issue('PAY-3', 'new', 'To Do', null) };
  const res = check(claims, issues, '2026-12-03');
  const dis = res.filter((r) => r.result.verdict === 'disagree').map((r) => r.keys[0] + ':' + r.kind).sort();
  assert.deepEqual(dis, ['PAY-1:date', 'PAY-1:status', 'PAY-2:status', 'PAY-3:status', 'PAY-3:version']);
  const st = res.find((r) => r.keys[0] === 'PAY-1' && r.kind === 'status');
  const fx = applyFix(PAGE, st, st.result, issues['PAY-1']);
  assert.ok(fx.storage.includes('<ac:parameter ac:name="title">IN PROGRESS</ac:parameter><ac:parameter ac:name="colour">Blue</ac:parameter>'));
  assert.equal(fx.storage.length - PAGE.length, 'IN PROGRESS'.length - 'DONE'.length + 'Blue'.length - 'Green'.length);
  const again = check(extractClaims(fx.storage, { projectKeys: new Set(['PAY']) }), issues, '2026-12-03').find((r) => r.keys[0] === 'PAY-1' && r.kind === 'status');
  assert.equal(again.result.verdict, 'agree');
  const dt = res.find((r) => r.keys[0] === 'PAY-1' && r.kind === 'date');
  assert.ok(applyFix(PAGE, dt, dt.result, issues['PAY-1']).storage.includes('<time datetime="2026-12-19" />'));
});

test('release pages: "not done" is only wrong if it shipped in that release', () => {
  const page = '<table><tbody><tr><th>JIRA</th><th>Status</th></tr><tr><td>' + jm('KX-5') + '</td><td>In review - not included</td></tr></tbody></table>';
  const claims = extractClaims(page, { titleVersion: '1.0', projectKeys: new Set(['KX']) });
  const later = { 'KX-5': issue('KX-5', 'done', 'Resolved', '1.1') };
  assert.equal(check(claims, later).find((c) => c.kind === 'status').result.verdict, 'agree');
  const same = { 'KX-5': issue('KX-5', 'done', 'Resolved', '1.0') };
  assert.equal(check(claims, same).find((c) => c.kind === 'status').result.verdict, 'disagree');
});

test('helpers', () => {
  assert.equal(parseDate('due 11th December 2024'), '2024-12-11');
  assert.equal(parseDate('Dec 5, 2026'), '2026-12-05');
  assert.equal(parseDate('next week'), null);
  assert.equal(versionFromTitle('Release Plan 4.0.0'), '4.0.0');
  assert.equal(claimCategory('Under Discussion'), 'new');
  assert.equal(claimCategory('Partially completed'), null);
  assert.equal(claimCategory('Accepted'), null);
  assert.equal(claimCategory('DONE'), 'done');
  assert.equal(claimCategory("Won't do"), 'dropped');
});

test('umbrella, rejected-but-done and "Later" are shown but not serious', () => {
  const raw = (key, cat, status, res, fix, subs = []) => normIssue({ key, fields: { summary: key, status: { name: status, statusCategory: { key: cat } }, resolution: res ? { name: res } : null, fixVersions: fix ? [{ name: fix }] : [], subtasks: subs.map((c) => ({ fields: { status: { statusCategory: { key: c } } } })) } });
  const issues = {
    'UM-1': raw('UM-1', 'indeterminate', 'In Progress', null, '2.0', ['done', 'done', 'new']),
    'RJ-1': raw('RJ-1', 'done', 'Resolved', 'Fixed', '1.5'),
    'LT-1': raw('LT-1', 'done', 'Closed', 'Later', null),
  };
  const [um] = check([{ kind: 'version', keys: ['UM-1'], value: '1.9' }], issues);
  assert.equal(um.result.verdict, 'disagree'); assert.equal(um.result.severity, 2); assert.match(um.result.jira, /2 of 3 sub-tasks done/);
  const [rj] = check([{ kind: 'status', keys: ['RJ-1'], value: 'Rejected' }], issues);
  assert.equal(rj.result.severity, 2);
  const [lt] = check([{ kind: 'status', keys: ['LT-1'], value: 'Done' }], issues);
  assert.equal(lt.result.severity, 2); assert.match(lt.result.why, /Later/);
  const [ac] = check([{ kind: 'status', keys: ['RJ-1'], value: 'Accepted' }], issues);
  assert.equal(ac.result.verdict, 'unknown'); assert.match(ac.result.why, /decision/);
});

test('a release Jira does not have is minor; Server user mentions are not compared', () => {
  const raw = (key, fix, assignee) => normIssue({ key, fields: { summary: key, status: { name: 'Resolved', statusCategory: { key: 'done' } }, resolution: { name: 'Fixed' }, fixVersions: [{ name: fix }], assignee } });
  const issues = { 'KX-1': raw('KX-1', '0.9.0.0'), 'KX-2': raw('KX-2', '2.0.0', { key: 'JIRAUSER1', displayName: 'Ana' }) };
  const versions = { KX: new Set(['0.9', '2']) };
  const [renamed] = check([{ kind: 'version', keys: ['KX-1'], value: '0.8.3' }], issues, undefined, { versions });
  assert.equal(renamed.result.severity, 2); assert.match(renamed.result.why, /not a version in Jira/);
  const [wrong] = check([{ kind: 'version', keys: ['KX-2'], value: '0.9' }], issues, undefined, { versions });
  assert.equal(wrong.result.severity, 3);
  const [owner] = check([{ kind: 'owner', keys: ['KX-2'], value: '8aa98087', user: true }], issues);
  assert.equal(owner.result.verdict, 'unknown');
});

test('open umbrella or merged-only tickets are minor; a row naming Jira’s release is not flagged; owner names fold accents', () => {
  const raw = (key, summary, cat, status, fix, assignee) => normIssue({ key, fields: { summary, status: { name: status, statusCategory: { key: cat } }, resolution: null, fixVersions: fix ? [{ name: fix }] : [], assignee } });
  const issues = { 'YN-1': raw('YN-1', '[Umbrella] Timeline service v2', 'new', 'Open'), 'YN-2': raw('YN-2', 'Rolling upgrades', 'new', 'Open'), 'YN-3': raw('YN-3', 'Real bug', 'new', 'Open'),
    'KF-1': raw('KF-1', 'Deprecate x', 'done', 'Resolved', '3.6.0'), 'HD-1': raw('HD-1', 'Router', 'indeterminate', 'In Progress', null, { displayName: 'Íñigo Goiri' }) };
  const [um] = check([{ kind: 'status', keys: ['YN-1'], value: 'Merged' }], issues);
  assert.equal(um.result.severity, 2); assert.match(um.result.why, /umbrella/);
  const [mg] = check([{ kind: 'status', keys: ['YN-2'], value: 'Merged in branch-2' }], issues);
  assert.equal(mg.result.severity, 2); assert.match(mg.result.why, /merged/);
  const [real] = check([{ kind: 'status', keys: ['YN-3'], value: 'Done' }], issues);
  assert.equal(real.result.severity, 3);
  const [weak] = check([{ kind: 'version', keys: ['KF-1'], value: '3.7.0', weak: true, context: 'KF-1 Majority was completed in 3.6' }], issues);
  assert.equal(weak.result.verdict, 'unknown');
  const [own] = check([{ kind: 'owner', keys: ['HD-1'], value: 'Inigo' }], issues);
  assert.equal(own.result.verdict, 'agree');
});

test('a known-error page: "Status: Known error" and "Until KEY is resolved" are open claims; "once KEY is resolved" is none', () => {
  const html = '<table><tbody><tr><th>Problem ticket</th><td>ITSM-7</td></tr><tr><th>Status</th><td>Known error</td></tr></tbody></table><p>Until ITSM-7 is resolved, ask the user to reconnect.</p><p>Once ITSM-7 is resolved, remove this page.</p>';
  const iss = { 'ITSM-7': issue('ITSM-7', 'done', 'Resolved', null) };
  const res = check(extractClaims(html, { projectKeys: new Set(['ITSM']) }), iss, '2026-12-11');
  assert.equal(res.length, 2);
  assert.ok(res.every((r) => r.result.verdict === 'disagree'));
  assert.equal(claimCategory('Known error'), 'indeterminate');
});
