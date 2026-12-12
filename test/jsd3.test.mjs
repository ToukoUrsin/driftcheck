import test from 'node:test';
import assert from 'node:assert/strict';
import { customerVersion, forCustomer, jsd3ToJira7, jira7ToJsd3 } from '../core/support.js';

test('Jira Service Desk 3.x maps to its Jira 7.x release', () => {
  assert.deepEqual(jsd3ToJira7([3, 1, 4]), [7, 1, 4]);
  assert.deepEqual(jsd3ToJira7([3, 5, 2]), [7, 3, 8]);
  assert.deepEqual(jsd3ToJira7([3, 16, 5]), [7, 13, 5]);
  assert.deepEqual(jira7ToJsd3([7, 6, 4]), [3, 9, 4]);
  assert.equal(jsd3ToJira7([3, 3, 2]), null);
});

test('a JSD 3.1.4 customer on a bug fixed in Jira 7.1.6 is still affected', () => {
  const f = { kind: 'says-open-but-fixed', key: 'JRASERVER-47568', jira: 'fixed in 7.1.6', ticket: { state: 'Closed', resolution: 'Fixed', fixVersions: [{ name: '7.1.6', ver: [7, 1, 6] }] } };
  const r = forCustomer(f, customerVersion('We run JSM 3.1.4'));
  assert.equal(r.status, 'needs-upgrade');
});

test('a JSM 5.12.3 request is judged on Jira 9.12.3 for a JRASERVER bug', () => {
  const f = { kind: 'says-open-but-fixed', key: 'JRASERVER-62072', jira: 'fixed in 9.4.18, 9.11.0', ticket: { state: 'Closed', resolution: 'Fixed', fixVersions: [{ name: '9.4.18', ver: [9, 4, 18] }, { name: '9.11.0', ver: [9, 11, 0] }] } };
  const r = forCustomer(f, customerVersion('Should we apply the workaround? We are on Jira Service Management 5.12.3 (Data Center).'));
  assert.equal(r.status, 'has-fix');
  assert.match(r.line, /9\.12\.3/);
});
