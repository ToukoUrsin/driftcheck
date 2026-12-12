// "Set up the support demo": copies one real Atlassian KB article into a space on this site and raises two clearly
// labelled demo requests in a service project that link it, one from a customer on an older release and one on a newer one.
// The article's line about the bug is real and out of date on Atlassian's own KB; the requests are synthetic.
import api, { route } from '@forge/api';
import { importArticles } from './kbservice.js';

const ARTICLE = '1108483872'; // "Jira/Service Management's notifications are piling up in the mail queue due to the bug JRASERVER-62072"
const jira = (path, method = 'GET', body) => api.asUser().requestJira(path, { method, headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: body ? JSON.stringify(body) : undefined });
async function j(res, what) { if (!res.ok) throw new Error(what + ': ' + res.status + ' ' + (await res.text()).slice(0, 240)); return res.status === 204 ? null : res.json(); }
const ADF = (paras) => ({ type: 'doc', version: 1, content: paras.map((p) => ({ type: 'paragraph', content: p.map((x) => (typeof x === 'string' ? { type: 'text', text: x } : { type: 'text', text: x.text, marks: [{ type: 'link', attrs: { href: x.href } }] })) })) });

const PREFER = /\b(problem|question|get .*help|get .*support|report a (system )?(issue|problem|bug)|ask a question|technical support)\b/i;
async function pickRequestType(sdId) {
  const rts = (await j(await jira(route`/rest/servicedeskapi/servicedesk/${sdId}/requesttype?limit=50`), 'request types')).values || [];
  const ordered = [...rts.filter((r) => PREFER.test(r.name)), ...rts.filter((r) => !PREFER.test(r.name))];
  let fallback = null;
  for (const rt of ordered.slice(0, 12)) {
    const f = await jira(route`/rest/servicedeskapi/servicedesk/${sdId}/requesttype/${rt.id}/field`);
    if (!f.ok) continue;
    const fields = (await f.json()).requestTypeFields || [];
    if (!fields.some((x) => x.fieldId === 'summary')) continue;
    if (fields.some((x) => x.required && !['summary', 'description'].includes(x.fieldId))) continue;
    const c = { id: rt.id, name: rt.name, hasDescription: fields.some((x) => x.fieldId === 'description') };
    if (c.hasDescription) return c;
    fallback = fallback || c;
  }
  if (fallback) return fallback;
  throw new Error('No request type in this project takes just a summary and description. Pick another service project.');
}

// A labelled synthetic customer to raise the demo requests on behalf of, so they read as coming from a customer, not from you.
// Found by name if an earlier run made it; created with an example.com address (a reserved domain: nobody receives mail there).
// Needs Jira admin to create a customer; without it the requests are raised by you, as before.
async function demoCustomer(sdId, displayName, email) {
  try {
    let id = null;
    const s = await jira(route`/rest/api/3/user/search?query=${displayName}`);
    if (s.ok) id = ((await s.json()) || []).find((u) => u.displayName === displayName && u.accountType === 'customer')?.accountId || null;
    if (!id) { const c = await jira(route`/rest/servicedeskapi/customer`, 'POST', { displayName, email }); if (c.ok) id = (await c.json()).accountId; }
    if (!id) return null;
    const add = await jira(route`/rest/servicedeskapi/servicedesk/${sdId}/customer`, 'POST', { accountIds: [id] });
    return add.ok || add.status === 204 ? id : null;
  } catch (e) { return null; }
}
async function raiseRequest(sd, rt, onBehalf, summary, description) {
  const fields = rt.hasDescription ? { summary, description } : { summary };
  let res = onBehalf ? await jira(route`/rest/servicedeskapi/request`, 'POST', { serviceDeskId: sd.id, requestTypeId: rt.id, raiseOnBehalfOf: onBehalf, requestFieldValues: fields }) : null;
  if (!res || !res.ok) res = await jira(route`/rest/servicedeskapi/request`, 'POST', { serviceDeskId: sd.id, requestTypeId: rt.id, requestFieldValues: fields });
  const r = await j(res, 'raise request');
  // a request type without a description field: put the text on the work item itself
  if (!rt.hasDescription) await jira(route`/rest/api/3/issue/${r.issueKey}`, 'PUT', { fields: { description: ADF(description.split('\n\n').map((p) => [p])) } });
  return r;
}

export async function seedSupport({ projectKey, spaceKey }) {
  if (!projectKey || !spaceKey) throw new Error('Pick a service project and a Confluence space.');
  const sds = (await j(await jira(route`/rest/servicedeskapi/servicedesk?limit=100`), 'service projects')).values || [];
  const sd = sds.find((s) => s.projectKey === projectKey);
  if (!sd) throw new Error(projectKey + ' is not a service project (Jira Service Management).');
  const imp = await importArticles({ spaceKey, ids: [ARTICLE], reset: true });
  const pg = imp.pages.find((p) => p.pageId);
  if (!pg) throw new Error('Could not copy the article: ' + (imp.pages[0]?.error || 'unknown error'));
  const sr = await j(await jira(route`/rest/api/3/serverInfo`), 'serverInfo');
  const link = sr.baseUrl + '/wiki/spaces/' + spaceKey + '/pages/' + pg.pageId;
  const rt = await pickRequestType(sd.id);
  const made = [];
  const cust = await demoCustomer(sd.id, 'Demo customer (synthetic)', 'driftcheck-demo-customer@example.com');
  const raise = async (summary, description) => (await raiseRequest(sd, rt, cust, summary, description)).issueKey;
  // 1: a customer on 9.4.12 (the 9.4 line got the fix in 9.4.18): the agent's reply links the article
  const a = await raise('[Driftcheck demo] Customers stopped getting email notifications',
    'Demo request made by Driftcheck (synthetic customer).\n\nSince this morning our customers get no emails from the portal. The outgoing mail queue keeps growing (over 3,000 items) and flushing it does nothing. We run Jira Service Management on Jira Data Center 9.4.12, two nodes.');
  await j(await jira(route`/rest/api/3/issue/${a}/comment`, 'POST', { body: ADF([['Thanks for the details. This matches a known bug, described in this article: ', { text: pg.title, href: link }, '. Please follow the workaround there (restart the mail queue job) and let us know if the queue drains.']]), properties: [{ key: 'sd.public.comment', value: { internal: false } }] }), 'agent reply');
  made.push({ key: a, customer: 'Jira 9.4.12', expect: 'still affected: workaround applies, 9.4.18 fixes it' });
  // 2: a customer on 9.12.3 pasted the same article: they already have the fix
  const b = await raise('[Driftcheck demo] Mail queue piling up after node restart',
    'Demo request made by Driftcheck (synthetic customer).\n\nOur mail queue is piling up again. I found this article and it says it is a known bug: ' + link + ' . Should we apply the workaround? We are on Jira Service Management 5.12.3 (Data Center).');
  made.push({ key: b, customer: 'Jira Service Management 5.12.3 (ships with Jira 9.12.3)', expect: 'has the fix: workaround not needed, look for another cause' });
  return { requests: made, customer: cust ? 'Demo customer (synthetic)' : 'you', article: { pageId: pg.pageId, title: pg.title, url: link }, requestType: rt.name, base: sr.baseUrl };
}


// "IT known-error demo": the same check for an internal IT team. A synthetic problem record, a known-error page laid out like
// Atlassian's ITSM known errors template (problem ticket, status, workaround while the error is active, solutions in progress),
// the problem resolved, and an employee's incident whose agent reply links the page.
export async function seedKnownError({ projectKey, spaceKey }) {
  if (!projectKey || !spaceKey) throw new Error('Pick a service project and a Confluence space.');
  const sds = (await j(await jira(route`/rest/servicedeskapi/servicedesk?limit=100`), 'service projects')).values || [];
  const sd = sds.find((s) => s.projectKey === projectKey);
  if (!sd) throw new Error(projectKey + ' is not a service project (Jira Service Management).');
  const proj = await j(await jira(route`/rest/api/3/project/${projectKey}`), 'project');
  const ptype = (proj.issueTypes || []).find((t) => /problem/i.test(t.name) && !t.subtask);
  if (!ptype) throw new Error(projectKey + ' has no Problem work type. Pick an IT service project (the IT service management template has one).');
  const sr = await j(await jira(route`/rest/api/3/serverInfo`), 'serverInfo');
  const prb = await j(await jira(route`/rest/api/3/issue`, 'POST', { fields: { project: { key: projectKey }, issuetype: { id: ptype.id }, summary: '[Driftcheck demo] VPN drops every 30 minutes on macOS 15.2',
    description: ADF([['Demo problem record made by Driftcheck (synthetic).'], ['Since macOS 15.2, the VPN client 5.1 disconnects Mac laptops every 30 minutes when Wi-Fi power saving is on. Permanent fix: roll out VPN client 5.2.']]) } }), 'create problem');
  const key = prb.key, href = sr.baseUrl + '/browse/' + key;
  const conf = (path, method = 'GET', body) => api.asUser().requestConfluence(path, { method, headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const sp = (await (await conf(route`/wiki/api/v2/spaces?keys=${spaceKey}`)).json()).results?.[0];
  if (!sp) throw new Error('Confluence space ' + spaceKey + ' not found.');
  const a = '<a href="' + href + '">' + key + '</a>';
  const body = '<ac:structured-macro ac:name="info" ac:schema-version="1"><ac:rich-text-body><p>Demo page made by Driftcheck (synthetic). Laid out like Atlassian\'s ITSM known errors template.</p></ac:rich-text-body></ac:structured-macro>' +
    '<h2>Known error</h2><table><tbody><tr><th>Problem ticket</th><td>' + a + '</td></tr><tr><th>Status</th><td>Known error</td></tr><tr><th>Services affected</th><td>Corporate VPN (Mac laptops)</td></tr></tbody></table>' +
    '<h2>Summary</h2><p>Since the macOS 15.2 update, the VPN client disconnects Mac laptops every 30 minutes.</p>' +
    '<h2>Causes</h2><p>VPN client 5.1 renews its session on a timer that macOS 15.2 pauses when Wi-Fi power saving is on.</p>' +
    '<h2>Workaround</h2><p>Until ' + a + ' is resolved, ask the user to turn off Wi-Fi power saving (System Settings, Battery, Options) and reconnect. The laptop battery drains faster while it is off.</p>' +
    '<h2>Solutions in progress</h2><p>A permanent fix is in progress under ' + a + ': rolling out VPN client 5.2 to all Mac laptops.</p>';
  const title = 'Known error: VPN drops every 30 minutes on macOS 15.2 (Driftcheck demo ' + key + ')';
  const pr = await conf(route`/wiki/api/v2/pages`, 'POST', { spaceId: sp.id, status: 'current', title, body: { representation: 'storage', value: body } });
  if (!pr.ok) throw new Error('Could not create the known-error page: ' + pr.status + ' ' + (await pr.text()).slice(0, 200));
  const page = await pr.json();
  const link = sr.baseUrl + '/wiki/spaces/' + spaceKey + '/pages/' + page.id;
  // the problem is solved: VPN client 5.2 rolled out. Nobody updates the known-error page.
  const tr = (await j(await jira(route`/rest/api/3/issue/${key}/transitions?expand=transitions.fields`), 'transitions')).transitions || [];
  const done = tr.find((t) => t.to?.statusCategory?.key === 'done' && /resolv|done|complete|close/i.test(t.name + ' ' + t.to.name)) || tr.find((t) => t.to?.statusCategory?.key === 'done');
  let resolved = false;
  if (done) {
    const withRes = done.fields?.resolution ? { fields: { resolution: { name: (done.fields.resolution.allowedValues || []).find((v) => /^done$/i.test(v.name))?.name || 'Done' } } } : {};
    const r = await jira(route`/rest/api/3/issue/${key}/transitions`, 'POST', { transition: { id: done.id }, ...withRes });
    resolved = r.ok || r.status === 204;
  }
  await jira(route`/rest/api/3/issue/${key}/comment`, 'POST', { body: ADF([['VPN client 5.2 is rolled out to all Mac laptops; the session no longer drops (demo).']]) });
  const rt = await pickRequestType(sd.id);
  const summary = '[Driftcheck demo] VPN keeps disconnecting on my MacBook';
  const desc = 'Demo request made by Driftcheck (synthetic employee).\n\nMy VPN drops every half hour since last week. MacBook Pro, macOS 15.2.';
  const emp = await demoCustomer(sd.id, 'Demo employee (synthetic)', 'driftcheck-demo-employee@example.com');
  const inc = await raiseRequest(sd, rt, emp, summary, desc);
  await j(await jira(route`/rest/api/3/issue/${inc.issueKey}/comment`, 'POST', { body: ADF([['This is a known error. Please follow the workaround here: ', { text: title, href: link }, '.']]), properties: [{ key: 'sd.public.comment', value: { internal: false } }] }), 'agent reply');
  return { problem: key, resolved, incident: inc.issueKey, page: { id: page.id, title, url: link }, base: sr.baseUrl };
}
