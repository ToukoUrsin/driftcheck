// "Seed demo": builds a small, clearly labelled synthetic release in the user's own Jira project
// and a Confluence status page that has drifted from it, so Driftcheck has something to find on an
// empty site. Everything is created as the signed-in user and can be deleted afterwards.
import api, { route } from '@forge/api';

async function j(res, what) {
  if (!res.ok) throw new Error(what + ': ' + res.status + ' ' + (await res.text()).slice(0, 300));
  return res.status === 204 ? null : res.json();
}
const jira = (path, method = 'GET', body) => api.asUser().requestJira(path, { method, headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: body ? JSON.stringify(body) : undefined });
const conf = (path, method = 'GET', body) => api.asUser().requestConfluence(path, { method, headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: body ? JSON.stringify(body) : undefined });

const ADF = (text) => ({ type: 'doc', version: 1, content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] });

// What Jira will say vs what the page will say. Two rows agree on purpose so the report isn't all red.
const PLAN = [
  { summary: 'Apple Pay in checkout', jira: 'indeterminate', fix: '2.4', page: { status: 'DONE', colour: 'Green', release: '2.4' } },
  { summary: 'Retry failed card payments automatically', jira: 'done', fix: '2.4', page: { status: 'IN PROGRESS', colour: 'Blue', release: '2.4' } },
  { summary: 'Remove legacy coupon endpoint', jira: 'done', fix: '2.5', page: { status: 'DONE', colour: 'Green', release: '2.4' } },
  { summary: 'Address autocomplete on mobile', jira: 'new', fix: '2.4', due: 19, page: { status: 'TO DO', colour: 'Grey', release: '2.4', due: 12 } },
  { summary: 'Checkout analytics events', jira: 'done', fix: '2.4', page: { status: 'DONE', colour: 'Green', release: '2.4' } },
  { summary: 'Guest checkout', jira: 'indeterminate', fix: '2.4', page: { status: 'IN PROGRESS', colour: 'Blue', release: '2.4' } },
];
const PROSE = { summary: 'Fraud score threshold per market', jira: 'new' };

function nextMonthDay(day) {
  const d = new Date();
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, day));
  return t.toISOString().slice(0, 10);
}

async function ensureVersion(projectId, existing, name) {
  const v = existing.find((x) => x.name === name);
  if (v) return v;
  return j(await jira(route`/rest/api/3/version`, 'POST', { name, projectId, released: false }), 'create version ' + name);
}

async function moveTo(key, category) {
  if (category === 'new') return;
  const t = await j(await jira(route`/rest/api/3/issue/${key}/transitions`), 'transitions');
  const pickT = (cat) => (t.transitions || []).find((x) => x.to?.statusCategory?.key === cat);
  if (category === 'done') {
    const ip = pickT('indeterminate');
    const dn = pickT('done');
    if (dn) return jira(route`/rest/api/3/issue/${key}/transitions`, 'POST', { transition: { id: dn.id } });
    if (ip) {
      await jira(route`/rest/api/3/issue/${key}/transitions`, 'POST', { transition: { id: ip.id } });
      const t2 = await j(await jira(route`/rest/api/3/issue/${key}/transitions`), 'transitions');
      const d2 = (t2.transitions || []).find((x) => x.to?.statusCategory?.key === 'done');
      if (d2) return jira(route`/rest/api/3/issue/${key}/transitions`, 'POST', { transition: { id: d2.id } });
    }
    return;
  }
  const tr = pickT(category);
  if (tr) return jira(route`/rest/api/3/issue/${key}/transitions`, 'POST', { transition: { id: tr.id } });
}

export async function seedDemo({ projectKey, spaceKey, accountId }) {
  const project = await j(await jira(route`/rest/api/3/project/${projectKey}?expand=issueTypes`), 'project');
  const type = (project.issueTypes || []).find((t) => !t.subtask && /task/i.test(t.name)) || (project.issueTypes || []).find((t) => !t.subtask && !/epic/i.test(t.name));
  if (!type) throw new Error('No issue type to create work items in ' + projectKey);
  const notes = [];
  // Versions: needs "Administer projects". Without it the demo still works, minus release checks.
  let versions = {};
  try {
    const existing = await j(await jira(route`/rest/api/3/project/${projectKey}/versions`), 'versions');
    for (const n of ['2.4', '2.5']) versions[n] = await ensureVersion(project.id, existing, n);
  } catch (e) { versions = {}; notes.push('Could not create releases 2.4/2.5 (needs project admin); release checks skipped.'); }

  const created = [];
  for (const p of [...PLAN, PROSE]) {
    const fields = { project: { id: project.id }, issuetype: { id: type.id }, summary: p.summary + ' (Driftcheck demo)', description: ADF('Synthetic demo work item created by Driftcheck "Seed demo". Safe to delete.') };
    if (p.fix && versions[p.fix]) fields.fixVersions = [{ id: versions[p.fix].id }];
    if (p.due) fields.duedate = nextMonthDay(p.due);
    if (accountId && p !== PROSE) fields.assignee = { accountId };
    let res = await jira(route`/rest/api/3/issue`, 'POST', { fields });
    if (!res.ok) { // some projects lack due date / fix version / assignee on the screen: retry with the basics
      delete fields.duedate; delete fields.assignee;
      res = await jira(route`/rest/api/3/issue`, 'POST', { fields });
    }
    const is = await j(res, 'create work item');
    await moveTo(is.key, p.jira);
    created.push({ ...p, key: is.key });
  }

  const space = (await j(await conf(route`/wiki/api/v2/spaces?keys=${spaceKey}`), 'space')).results?.[0];
  if (!space) throw new Error('Space ' + spaceKey + ' not found');
  const lz = (t, c) => '<ac:structured-macro ac:name="status" ac:schema-version="1"><ac:parameter ac:name="title">' + t + '</ac:parameter><ac:parameter ac:name="colour">' + c + '</ac:parameter></ac:structured-macro>';
  const jm = (k) => '<ac:structured-macro ac:name="jira" ac:schema-version="1"><ac:parameter ac:name="key">' + k + '</ac:parameter></ac:structured-macro>';
  const who = accountId ? '<ac:link><ri:user ri:account-id="' + accountId + '" /></ac:link>' : 'Release team';
  const rows = created.filter((c) => c !== created[created.length - 1]).map((c) =>
    '<tr><td>' + jm(c.key) + '</td><td>' + who + '</td><td>' + lz(c.page.status, c.page.colour) + '</td><td>' + (versions['2.4'] ? c.page.release : '') + '</td><td>' + (c.page.due ? '<time datetime="' + nextMonthDay(c.page.due) + '" />' : '') + '</td></tr>').join('');
  const prose = created[created.length - 1];
  const body =
    '<ac:structured-macro ac:name="info" ac:schema-version="1"><ac:rich-text-body><p>Synthetic demo page created by Driftcheck "Seed demo". The work items are real items in ' + projectKey + ', made for this demo. Safe to delete.</p></ac:rich-text-body></ac:structured-macro>' +
    '<h2>Checkout 2.4: where we are</h2><p>Updated by the release team every Friday. Ask in the release channel before changing scope.</p>' +
    '<table><tbody><tr><th>Work item</th><th>Owner</th><th>Status</th><th>Release</th><th>Due</th></tr>' + rows + '</tbody></table>' +
    '<h2>Notes</h2><ul><li><p>' + prose.key + ' (fraud score threshold) is done and shipped in 2.4.</p></li><li><p>Payments QA sign-off is booked for the week after code freeze.</p></li></ul>';
  const title = 'Checkout 2.4 release status (Driftcheck demo ' + new Date().toISOString().slice(0, 16).replace('T', ' ') + ')';
  const page = await j(await conf(route`/wiki/api/v2/pages`, 'POST', { spaceId: space.id, status: 'current', title, body: { representation: 'storage', value: body } }), 'create page');
  return { pageId: page.id, title, url: page._links?.base ? page._links.base + page._links.webui : null, keys: created.map((c) => c.key), notes };
}
