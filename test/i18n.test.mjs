// Localized Jira names: Jira answers anonymous calls in the caller's Accept-Language and Forge calls in the user's
// profile language, so the fixed / won't fix / open verdict must come from the resolution id (jira.atlassian.com)
// and status.statusCategory.key, with English names only as the fallback. Run: node --test test/
import test from 'node:test';
import assert from 'node:assert/strict';
import { ticketState, resolutionOf, judgeKb } from '../core/kb.js';
import { normIssue } from '../core/compare.js';
import { keyedSentences } from '../core/kbtext.js';

const PJ = 'https://jira.atlassian.com';
// a raw issue as jira.atlassian.com returns it (resolution.self and id present), with display names in any language
const pub = (key, cat, statusName, res, fix = []) => ({ key, self: PJ + '/rest/api/2/issue/1', fields: { summary: 'S',
  status: { name: statusName, statusCategory: { key: cat, name: statusName } },
  resolution: res ? { self: PJ + '/rest/api/2/resolution/' + res[0], id: String(res[0]), name: res[1] } : null,
  fixVersions: fix.map((name) => ({ name })), resolutiondate: res ? '2022-07-21T00:00:00.000+0000' : null, issuetype: { name: '故障' } } });
// a raw issue from some customer's own Jira site (ids are per site, so only names and the status category say anything)
const site = (key, cat, statusName, res) => ({ key, self: 'https://acme.atlassian.net/rest/api/3/issue/1', fields: { summary: 'S',
  status: { name: statusName, statusCategory: { key: cat } }, resolution: res ? { self: 'https://acme.atlassian.net/rest/api/3/resolution/' + res[0], id: String(res[0]), name: res[1] } : null, fixVersions: [] } });

test('jira.atlassian.com resolutions in Chinese: the id decides, the English name is shown', () => {
  const fixed = ticketState(pub('JRASERVER-1', 'done', '已关闭', [1, '已修复']));
  assert.equal(fixed.state, 'fixed');
  assert.equal(fixed.resolution, 'Fixed');
  assert.equal(fixed.resolutionId, '1');
  assert.equal(ticketState(pub('JRASERVER-2', 'done', '已关闭', [17, '完成'])).state, 'fixed');
  assert.equal(ticketState(pub('JRASERVER-3', 'done', '已关闭', [16, '已部署'])).state, 'fixed');
  const wont = ticketState(pub('JRASERVER-4', 'done', '已关闭', [2, '不会修复']));
  assert.equal(wont.state, 'closed-unfixed');
  assert.equal(wont.resolution, "Won't Fix");
  assert.equal(ticketState(pub('JRASERVER-5', 'done', 'Geschlossen', [10000, 'Wird nicht erledigt'])).state, 'closed-unfixed');
  assert.equal(ticketState(pub('JRASERVER-6', 'done', '已关闭', [3, '重复'])).state, 'moved');
  assert.equal(ticketState(pub('JRASERVER-7', 'done', '已关闭', [7, '本地已解决'])).state, 'closed-other');
});

test('no resolution: the status category decides open, whatever the status is called', () => {
  assert.equal(ticketState(pub('JRASERVER-8', 'new', '需要分类', null)).state, 'open');
  assert.equal(ticketState(pub('JRASERVER-9', 'indeterminate', '处理中', null)).state, 'open');
  // closed without a resolution: not known to be fixed, and not open either
  assert.equal(ticketState(pub('JRASERVER-10', 'done', '已关闭', null)).state, 'closed-other');
});

test('English names stay the fallback where no id is known', () => {
  assert.equal(ticketState(site('ACME-1', 'done', 'Done', [10000, 'Done'])).state, 'fixed');
  assert.equal(ticketState(site('ACME-2', 'done', 'Done', [10001, "Won't Do"])).state, 'closed-unfixed');
  // a site's own ids mean nothing: id 2 here is not jira.atlassian.com's Won't Fix
  assert.equal(ticketState(site('ACME-3', 'done', 'Done', [2, 'Done'])).state, 'fixed');
  // a localized name on a site with unknown ids: closed, but not counted as fixed or as open
  assert.equal(ticketState(site('ACME-4', 'done', 'Valmis', [10000, 'Valmis'])).state, 'closed-other');
  assert.equal(resolutionOf(site('ACME-5', 'new', 'Tehtävä', null)), null);
  // issue JSON without ids (older fixtures, Server): names alone
  assert.equal(ticketState({ key: 'X-1', fields: { status: { name: 'Closed' }, resolution: { name: 'Fixed' } } }).state, 'fixed');
});

test('a localized fixed ticket still contradicts "open issue being tracked"', () => {
  const art = '<h2>Cause</h2><p>This is an open issue being tracked at <a href="https://jira.atlassian.com/browse/JRASERVER-45878">JRASERVER-45878</a>.</p>';
  const units = keyedSentences(art, /\b(JRASERVER|CONFSERVER)-\d+\b/g);
  const tickets = { 'JRASERVER-45878': pub('JRASERVER-45878', 'done', '已关闭', [1, '已修复'], ['7.2.0']) };
  const out = judgeKb(units[0], tickets, art);
  assert.equal(out.length, 1);
  assert.equal(out[0].kind, 'says-open-but-fixed');
  assert.match(out[0].jira, /fixed in 7\.2\.0/);
  // and a localized Won't Fix is "closed, no fix coming", not "fixed"
  const out2 = judgeKb(units[0], { 'JRASERVER-45878': pub('JRASERVER-45878', 'done', '已关闭', [2, '不会修复']) }, art);
  assert.ok(out2.every((f) => f.kind !== 'says-open-but-fixed'));
});

test('compare: localized resolutions on jira.atlassian.com map by id', () => {
  assert.equal(normIssue(pub('JRASERVER-11', 'done', '已关闭', [1, '已修复'])).category, 'done');
  assert.equal(normIssue(pub('JRASERVER-12', 'done', '已关闭', [2, '不会修复'])).category, 'dropped');
  assert.equal(normIssue(pub('JRASERVER-13', 'done', '已关闭', [3, '重复'])).category, 'neutral');
  assert.equal(normIssue(pub('JRASERVER-14', 'indeterminate', '处理中', null)).category, 'indeterminate');
  assert.equal(normIssue(pub('JRASERVER-12', 'done', '已关闭', [2, '不会修复'])).resolution, "Won't Fix");
  // English fallback unchanged
  assert.equal(normIssue(site('ACME-6', 'done', 'Done', [10001, "Won't Do"])).category, 'dropped');
});
