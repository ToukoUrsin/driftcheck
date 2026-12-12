// What a stale line means for one customer's release, per product. Run: node --test test/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { customerVersion, forCustomer, replyText, productOfKey } from '../core/support.js';
import { parseVer } from '../core/kb.js';

const fixed = (key, vers, resolved = '2024-07-30') => ({ kind: 'says-open-but-fixed', key, jira: 'fixed in ' + vers.join(', ') + ' (resolved ' + resolved + ')', ticket: { state: 'fixed', resolution: 'Fixed', resolved, fixVersions: vers.map((n) => ({ name: n, ver: parseVer(n) })) } });

test('a customer on the bug fix line before the fix is still affected; after it, already fixed', () => {
  const f = fixed('JRASERVER-62072', ['9.4.18', '9.11.0']);
  assert.equal(forCustomer(f, customerVersion('We run Jira Data Center 9.4.12, two nodes')).status, 'needs-upgrade');
  assert.equal(forCustomer(f, customerVersion('We run Jira Data Center 9.4.12')).upgradeTo, '9.4.18');
  assert.equal(forCustomer(f, customerVersion('We are on Jira 9.12.3')).status, 'has-fix');
});

test('each finding is judged against the release of its own product', () => {
  const cv = customerVersion('Jira 9.12.3 with Bitbucket Data Center 8.19.5');
  assert.equal(cv.all.length, 2);
  assert.equal(forCustomer(fixed('BSERV-13613', ['9.3.0']), cv).status, 'needs-upgrade');
  assert.equal(forCustomer(fixed('JRASERVER-76117', ['9.4.25', '9.12.12', '9.13.0']), cv).status, 'needs-upgrade');
  assert.equal(forCustomer(fixed('JRASERVER-62072', ['9.4.18', '9.11.0']), cv).status, 'has-fix');
});

test('a release of another product says nothing about this one', () => {
  const r = forCustomer(fixed('BSERV-13613', ['9.3.0']), customerVersion('We run Jira Data Center 9.12.3'));
  assert.equal(r.status, 'unknown');
  assert.match(r.line, /^The customer named Jira 9\.12\.3, not a Bitbucket release/);
});

test('Jira Agile add-on versions are not Jira releases', () => {
  const r = forCustomer(fixed('JSWSERVER-10140', ['6.4.0.3']), customerVersion('Jira 6.3.4'));
  assert.equal(r.status, 'unknown');
});

test('a bare release number applies to the article\'s product', () => {
  assert.equal(forCustomer(fixed('CONFSERVER-29309', ['5.1.5']), customerVersion('version 5.1.2')).status, 'needs-upgrade');
  assert.equal(productOfKey('CONFSERVER-29309'), 'Confluence');
});

test('a title in quotes is not quoted twice', () => {
  const t = replyText({ title: '"Smudge error" when cloning a repository', f: fixed('BSERV-13613', ['9.3.0']), cv: null });
  assert.ok(!t.includes('""'));
});

test('a fix only on newer lines: says no release of the customer line has it', () => {
  const r = forCustomer(fixed('JRASERVER-77777', ['9.4.0', '9.6.0']), customerVersion('We run Jira 8.20.10'));
  assert.equal(r.status, 'needs-upgrade');
  assert.equal(r.upgradeTo, '9.4.0');
  assert.match(r.line, /No 8\.20\.x release has the fix/);
});

test('a still-affected customer reads what changed first, not "out of date"; a Known problems list is named as a list', () => {
  const f = { ...fixed('JRASERVER-62379', ['9.4.11', '9.10.0'], '2023-07-11'), says: 'Known problems' };
  const r = replyText({ title: 'Periodic full reindex', f, cv: customerVersion('Jira 8.20.5') });
  assert.match(r, /^An update to "Periodic full reindex": it lists JRASERVER-62379 under \u201cKnown problems\u201d, but Jira shows it fixed in 9\.4\.11/);
  assert.doesNotMatch(r, /out of date/);
  assert.match(r, /workaround still applies until you upgrade to 9\.4\.11 or a later 9\.4\.x, or 9\.10\.0 or later\./);
});

const unfixed = (key, resolution) => ({ kind: 'says-tracked-but-closed-unfixed', key, jira: 'closed (' + resolution + ')', ticket: { state: 'closed', resolution, resolved: '2016-03-01', fixVersions: [] } });
test('a work item closed as Obsolete is not sold to the customer as a permanent workaround', () => {
  const f = unfixed('CONFSERVER-33994', 'Obsolete');
  assert.match(forCustomer(f, null).line, /may no longer apply/);
  const r = replyText({ title: 'Tool tips', f, cv: null });
  assert.doesNotMatch(r, /long-term answer/);
  assert.match(replyText({ title: 'X', f: unfixed('JRASERVER-1', "Won't Fix"), cv: null }), /long-term answer/);
});

test('a Cloud customer: Data Center fix releases do not apply; a fixed Cloud work item does', () => {
  const cv = customerVersion('we are on the latest cloud');
  assert.equal(cv.cloud, true);
  const dc = forCustomer(fixed('JRASERVER-36940', ['8.0.0']), customerVersion('We use Jira Cloud'));
  assert.equal(dc.status, 'unknown');
  assert.match(dc.line, /Data Center work item/);
  const cl = { kind: 'says-open-but-fixed', key: 'JRACLOUD-1234', jira: 'fixed', ticket: { state: 'fixed', resolution: 'Fixed', resolved: '2024-01-02', fixVersions: [] } };
  assert.equal(forCustomer(cl, cv).status, 'has-fix');
  assert.equal(customerVersion('We plan to migrate to cloud next year'), null);
  assert.equal(customerVersion('Jira Data Center 9.4.12, moving to cloud later').name, '9.4.12');
});

test('Cloud and no-release replies speak to the customer, not the agent', () => {
  const f = { kind: 'says-open-but-fixed', key: 'JRASERVER-62072', jira: 'fixed in 9.4.18, 9.11.0', says: 'has not been fixed yet', ticket: { resolution: 'Fixed', resolved: '2023-08-30', fixVersions: [{ name: '9.11.0', ver: [9, 11, 0] }] } };
  const cv = customerVersion('we are on Jira Cloud');
  const r = replyText({ title: 'Mail queue', f, cv });
  assert.doesNotMatch(r, /Ask whether|The customer is/);
  assert.match(r, /You're on Jira Cloud/);
  assert.match(forCustomer(f, cv).line, /Ask whether/);
  const it = { kind: 'says-open-but-fixed', key: 'ITS-1', jira: 'resolved', says: 'until ITS-1 is resolved', ticket: { resolution: 'Done', resolved: '2026-12-01', fixVersions: [] } };
  assert.doesNotMatch(replyText({ title: 'VPN', f: it, cv: null }), /this user/);
});

test('a fix in an older feature release and again on a newer line: say Jira does not settle it', () => {
  const vv = (n) => ({ name: n, ver: parseVer(n) });
  const f = { kind: 'says-open-but-fixed', key: 'JRASERVER-76117', jira: 'fixed', says: 'known issue', ticket: { resolution: 'Fixed', resolved: '2024-01-01', fixVersions: ['9.4.25', '9.12.12', '9.13.0', '9.17.2', '10.0.0'].map(vv) } };
  const r = forCustomer(f, customerVersion('Jira 9.15.2'));
  assert.equal(r.status, 'unknown');
  assert.match(r.line, /9\.13\.0/); assert.match(r.line, /9\.17\.2/);
  assert.equal(forCustomer(f, customerVersion('Jira 9.12.12')).status, 'has-fix');
  assert.equal(forCustomer(f, customerVersion('Jira 9.17.1')).status, 'needs-upgrade');
});
test('long article titles are not quoted in the reply', () => {
  const f = { kind: 'says-open-but-fixed', key: 'JRASERVER-62072', jira: 'fixed in 9.11.0', says: 'has not been fixed yet', ticket: { resolution: 'Fixed', resolved: '2023-08-30', fixVersions: [{ name: '9.11.0', ver: [9, 11, 0] }] } };
  assert.match(replyText({ title: 'Jira/Service Managements notifications are piling up in the mail queue due to the bug JRASERVER-62072', f, cv: customerVersion('Jira 9.12.3') }), /^An update to the article linked here/);
  assert.match(replyText({ title: 'Mail queue stuck', f, cv: null }), /"Mail queue stuck"/);
});

test('a Data Center customer and a Cloud work item: no fix claim, a platform warning', () => {
  const cl = { kind: 'says-open-but-fixed', key: 'JRACLOUD-80945', jira: 'fixed', ticket: { state: 'fixed', resolution: 'Fixed', resolved: '2024-01-02', fixVersions: [] } };
  const r = forCustomer(cl, customerVersion('Jira 9.4.12'));
  assert.equal(r.status, 'unknown');
  assert.match(r.line, /Cloud work item/);
  assert.match(r.reply, /tracks the problem on Cloud/);
  assert.doesNotMatch(r.reply, /Look for/);
  assert.equal(forCustomer(cl, null).status, 'check-rollout');
});

test('a wrong fix version is quoted as a fix version, not as "still open"', () => {
  const f = { key: 'CWD-1655', kind: 'fixed-version-mismatch', says: 'fixed in 2.0.3', jira: 'fixed in 2.2.2', ticket: { state: 'fixed', resolution: 'Fixed', fixVersions: [{ name: '2.2.2', ver: [2, 2, 2] }] } };
  const r = replyText({ title: 'LDAP Search Fails', f, cv: customerVersion('Crowd 2.1.0') });
  assert.match(r, /says CWD-1655 is fixed in 2\.0\.3, but Jira lists the fix in 2\.2\.2\./);
  assert.doesNotMatch(r, /still open/);
});

test('a release line without a patch level ("9.4 LTS") is read, and the answer asks for the patch level', () => {
  const cv = customerVersion('Our Jira is on 9.4 LTS');
  assert.equal(cv.label, 'Jira 9.4');
  const r = forCustomer(fixed('JRASERVER-62072', ['9.4.18', '9.11.0'], '2023-08-30'), cv);
  assert.equal(r.status, 'unknown');
  assert.match(r.reply, /fix is in 9\.4\.18/);
  assert.match(r.reply, /Which 9\.4\.x release/);
  assert.equal(forCustomer(fixed('JRASERVER-62072', ['9.4.18', '9.11.0'], '2023-08-30'), customerVersion('We are on Jira 9.12')).status, 'has-fix');
  assert.equal(customerVersion('version: 9.4 LTS').name, '9.4');
});

test('a fixed bug that leaves bad data behind: the upgrade stops it, the repair steps may still be needed', () => {
  const f = fixed('CONFSERVER-25189', ['7.13.0']);
  f.ticket.summary = 'Confluence Page View Restriction is not Inherited when Ancestor CONFANCESTORS Table Gets out of Sync';
  const r = forCustomer(f, customerVersion('Confluence 7.19.2'));
  assert.equal(r.status, 'has-fix');
  assert.match(r.line, /shouldn't happen again; data the bug already changed may still need the repair steps/);
  assert.doesNotMatch(r.line, /workaround isn't needed/);
});

test('a fix backported to some lines: the reply names each line, and "or later" only for the newest', () => {
  const r = forCustomer(fixed('JRASERVER-62072', ['9.4.18', '9.11.0'], '2023-08-30'), customerVersion('Jira 9.4.12'));
  assert.match(r.line, /until you upgrade to 9\.4\.18 or a later 9\.4\.x, or 9\.11\.0 or later\./);
  const r2 = forCustomer(fixed('JRASERVER-67279', ['9.12.17', '9.17.5', '10.2.0'], '2024-11-14'), customerVersion('JSM 5.4.2'));
  assert.match(r2.line, /No Jira 9\.4\.x release has the fix, so the workaround still applies until you upgrade to Jira 9\.12\.17 or a later 9\.12\.x, 9\.17\.5 or a later 9\.17\.x, or 10\.2\.0 or later\./);
  const r3 = forCustomer(fixed('JRASERVER-67279', ['9.12.17', '9.17.5', '10.2.0'], '2024-11-14'), customerVersion('Jira 9.17.2'));
  assert.match(r3.line, /until you upgrade to 9\.17\.5 or a later 9\.17\.x, or 10\.2\.0 or later\./);
});

test('every product family: a release of another product is named, for every verdict', () => {
  const nofix = (key) => ({ kind: 'says-tracked-but-closed-unfixed', key, says: 'tracked', jira: "closed as Won't Fix", ticket: { state: 'closed', resolution: "Won't Fix", resolved: '2016-03-01', fixVersions: [] } });
  const jira = customerVersion('Our Jira Software Data Center 8.20.10 shows this');
  // the judges' case: a Won't Fix Bitbucket bug for a customer who named only a Jira release
  const b = forCustomer(nofix('BSERV-3461'), jira);
  assert.equal(b.status, 'no-fix-coming');
  assert.match(b.line, /^The customer named Jira 8\.20\.10, not a Bitbucket release/);
  assert.equal(b.otherProduct, true);
  const rb = replyText({ title: 'Merge fails', f: nofix('BSERV-3461'), cv: jira });
  assert.match(rb, /BSERV-3461 is a Bitbucket bug, and you mentioned Jira 8\.20\.10/);
  assert.doesNotMatch(rb, /The customer named/);
  for (const [key, prod] of [['BSERV-1', 'Bitbucket'], ['BCLOUD-1', 'Bitbucket'], ['CONFSERVER-1', 'Confluence'], ['CONFCLOUD-1', 'Confluence'], ['BAM-1', 'Bamboo'], ['CWD-1', 'Crowd'], ['FE-1', 'Fisheye'], ['CRUC-1', 'Crucible']]) {
    for (const f of [nofix(key), fixed(key, ['7.21.0']), fixed(key, [])]) {
      const r = forCustomer(f, jira);
      assert.match(r.line, new RegExp('not a ' + prod + ' release'), key + ' ' + r.status);
      assert.match(replyText({ title: 'T', f, cv: jira }), new RegExp(key + ' is a ' + prod + ' bug'), key + ' reply');
    }
  }
  for (const [key, cv] of [['JRASERVER-1', 'Confluence 7.19.2'], ['JSWSERVER-1', 'Bitbucket 8.9.1'], ['JSDSERVER-1', 'Bamboo 9.2.1'], ['JRACLOUD-1', 'Crowd 5.1.0']]) {
    assert.match(forCustomer(nofix(key), customerVersion(cv)).line, /^The customer named .*, not a Jira( Service Management)? release/, key);
    assert.match(forCustomer(fixed(key, ['9.4.18']), customerVersion(cv)).line, /The customer named .*, not (a|their) Jira( Service Management)? release/, key);
  }
  // a Cloud customer of another product
  assert.match(forCustomer(fixed('CONFCLOUD-1', []), customerVersion('We use Jira Cloud')).line, /named Jira Cloud, not Confluence/);
  // no mismatch: the product's own release, Jira and JSM (one installation), a bare number, no release at all
  assert.equal(forCustomer(nofix('BSERV-3461'), customerVersion('Bitbucket 8.9.1')).otherProduct, undefined);
  assert.equal(forCustomer(nofix('JSDSERVER-1'), customerVersion('Jira 9.4.12')).otherProduct, undefined);
  assert.equal(forCustomer(nofix('JRASERVER-1'), customerVersion('JSM 5.4.10')).otherProduct, undefined);
  assert.equal(forCustomer(fixed('JSDCLOUD-1', []), customerVersion('We use Jira Cloud')).otherProduct, undefined);
  assert.equal(forCustomer(fixed('BSERV-1', ['7.21.0']), customerVersion('version 7.20.1')).status, 'needs-upgrade');
  assert.equal(forCustomer(nofix('BSERV-3461'), null).otherProduct, undefined);
  // a customer who named two products is judged on the right one, with no mismatch
  assert.equal(forCustomer(nofix('BSERV-3461'), customerVersion('Jira 9.12.3 with Bitbucket 8.19.5')).otherProduct, undefined);
});

test('a JSM release is named as the customer said it, with the Jira release it is built on after it', () => {
  const f = fixed('JRASERVER-62072', ['9.4.18', '9.11.0'], '2023-08-30');
  const cv = customerVersion('We are on JSM 5.4.10');
  const r = forCustomer(f, cv);
  assert.equal(r.status, 'needs-upgrade');
  assert.match(r.line, /^You run Jira Service Management 5\.4\.10 \(built on Jira 9\.4\.10\)/);
  assert.doesNotMatch(r.line, /You run Jira 9\.4\.10/);
  assert.match(r.line, /until you upgrade to Jira 9\.4\.18 or a later 9\.4\.x, or 9\.11\.0 or later\./);
  assert.match(replyText({ title: 'Mail queue stuck', f, cv }), /You run Jira Service Management 5\.4\.10 \(built on Jira 9\.4\.10\)/);
  assert.match(forCustomer(f, customerVersion('Jira Service Management 5.12.3')).line, /^You run Jira Service Management 5\.12\.3 \(built on Jira 9\.12\.3\), which has the fix for JRASERVER-62072 \(from Jira 9\.11\.0\)/);
  // the other way round: a Jira release on a JSM work item leads with Jira
  const j = forCustomer(fixed('JSDSERVER-13967', ['5.12.2']), customerVersion('We run Jira 9.12.3'));
  assert.match(j.line, /^You run Jira 9\.12\.3 \(Jira Service Management 5\.12\.3\), which has the fix for JSDSERVER-13967 \(from Jira Service Management 5\.12\.2\)/);
  // Jira Service Desk 3.x on its own table
  assert.match(forCustomer({ ...fixed('JRASERVER-47568', ['7.1.6']) }, customerVersion('We run JSM 3.1.4')).line, /^You run Jira Service Management 3\.1\.4 \(built on Jira 7\.1\.4\)/);
  // a JSM release line without a patch level stays a line, asked about in JSM numbers
  const ln = forCustomer(f, customerVersion('We are on JSM 5.4'));
  assert.equal(ln.status, 'unknown');
  assert.match(ln.reply, /Which Jira Service Management 5\.4\.x release are you on\?/);
});
