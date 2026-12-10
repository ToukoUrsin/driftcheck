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

export async function seedSupport({ projectKey, spaceKey }) {
  if (!projectKey || !spaceKey) throw new Error('Pick a service project and a Confluence space.');
  const sds = (await j(await jira(route`/rest/servicedeskapi/servicedesk?limit=100`), 'service projects')).values || [];
  const sd = sds.find((s) => s.projectKey === projectKey);
  if (!sd) throw new Error(projectKey + ' is not a service project (Jira Service Management).');
  const imp = await importArticles({ spaceKey, ids: [ARTICLE] });
  const pg = imp.pages.find((p) => p.pageId);
  if (!pg) throw new Error('Could not copy the article: ' + (imp.pages[0]?.error || 'unknown error'));
  const sr = await j(await jira(route`/rest/api/3/serverInfo`), 'serverInfo');
  const link = sr.baseUrl + '/wiki/spaces/' + spaceKey + '/pages/' + pg.pageId;
  const rt = await pickRequestType(sd.id);
  const made = [];
  const raise = async (summary, description) => {
    const r = await j(await jira(route`/rest/servicedeskapi/request`, 'POST', { serviceDeskId: sd.id, requestTypeId: rt.id, requestFieldValues: rt.hasDescription ? { summary, description } : { summary } }), 'raise request');
    // a request type without a description field: put the text on the work item itself
    if (!rt.hasDescription) await jira(route`/rest/api/3/issue/${r.issueKey}`, 'PUT', { fields: { description: ADF(description.split('\n\n').map((p) => [p])) } });
    return r.issueKey;
  };
  // 1: a customer on 9.4.12 (the 9.4 line got the fix in 9.4.18): the agent's reply links the article
  const a = await raise('[Driftcheck demo] Customers stopped getting email notifications',
    'Demo request made by Driftcheck (synthetic customer).\n\nSince this morning our customers get no emails from the portal. The outgoing mail queue keeps growing (over 3,000 items) and flushing it does nothing. We run Jira Service Management on Jira Data Center 9.4.12, two nodes.');
  await j(await jira(route`/rest/api/3/issue/${a}/comment`, 'POST', { body: ADF([['Thanks for the details. This matches a known bug, described in this article: ', { text: pg.title, href: link }, '. Please follow the workaround there (restart the mail queue job) and let us know if the queue drains.']]), properties: [{ key: 'sd.public.comment', value: { internal: false } }] }), 'agent reply');
  made.push({ key: a, customer: 'Jira 9.4.12', expect: 'still affected: workaround applies, 9.4.18 fixes it' });
  // 2: a customer on 9.12.3 pasted the same article: they already have the fix
  const b = await raise('[Driftcheck demo] Mail queue piling up after node restart',
    'Demo request made by Driftcheck (synthetic customer).\n\nOur mail queue is piling up again. I found this article and it says it is a known bug: ' + link + ' . Should we apply the workaround? We are on Jira Data Center 9.12.3.');
  made.push({ key: b, customer: 'Jira 9.12.3', expect: 'has the fix: workaround not needed, look for another cause' });
  return { requests: made, article: { pageId: pg.pageId, title: pg.title, url: link }, requestType: rt.name, base: sr.baseUrl };
}
