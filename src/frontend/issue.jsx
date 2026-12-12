// Jira issue panel "Pages that cite this work item": Confluence pages that say something about this work item that Jira
// contradicts. (On a request, the "KB articles vs Jira" panel is the other job: the articles linked on that request, for its customer.)
import React, { useEffect, useState } from 'react';
import ForgeReconciler, { useProductContext, Stack, Inline, Text, Link, Spinner, SectionMessage, Button, Heading } from '@forge/react';
import { invoke, showFlag, events } from '@forge/bridge';
import { ClaimCard } from './components.jsx';

const App = () => {
  const ctx = useProductContext();
  const key = ctx?.extension?.issue?.key;
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(null);
  const load = () => { setData(null); invoke('docsForIssue', { issueKey: key }).then(setData); };
  useEffect(() => { if (key) load(); }, [key]);
  // when the work item changes (status, resolution, fix version), check its pages again without a click
  useEffect(() => {
    if (!key) return undefined;
    let t = null, t2 = null;
    const again = () => invoke('docsForIssue', { issueKey: key }).then((d) => { if (d && !d.error) setData(d); });
    const sub = events.on('JIRA_ISSUE_CHANGED', () => { console.log('driftcheck: work item changed, checking its pages again'); clearTimeout(t); clearTimeout(t2); t = setTimeout(again, 1500); t2 = setTimeout(again, 6000); });
    // UI Kit panels may not get that event: also watch the work item's state, every 4 s for 15 minutes
    let last = null, n = 0;
    const poll = setInterval(async () => {
      if (++n > 225) { clearInterval(poll); return; }
      const s = await invoke('issueState', { issueKey: key }).catch(() => null);
      if (!s || s.error) return;
      if (last !== null && s.state !== last) { clearTimeout(t); t = setTimeout(again, 300); }
      last = s.state;
    }, 4000);
    return () => { clearTimeout(t); clearTimeout(t2); clearInterval(poll); Promise.resolve(sub).then((s) => s?.unsubscribe?.()); };
  }, [key]);
  if (!data) return <Inline space="space.100" alignBlock="center"><Spinner size="small" /><Text>Reading Confluence pages that mention this work item…</Text></Inline>;
  if (data.error) return <SectionMessage appearance="error" title="Couldn't search Confluence"><Text>{data.error}</Text><Text>Driftcheck has to be installed on Confluence on this site too.</Text></SectionMessage>;
  const pages = data.pages || [];
  const wrong = pages.filter((p) => p.rows.some((r) => r.result.verdict === 'disagree'));
  const right = pages.filter((p) => !p.rows.some((r) => r.result.verdict === 'disagree'));
  const fix = async (p, r, mode = 'note') => {
    setBusy(p.pageId + ':' + r.id + ':' + mode);
    const res = await invoke('fixClaim', { pageId: p.pageId, claimId: r.id, version: p.version, mode });
    setBusy(null);
    showFlag({ id: 'dc-' + r.id, title: res.ok ? 'Page updated' : "Couldn't update the page", description: res.ok ? p.title + ': ' + res.summary : res.reason || res.error, type: res.ok ? 'success' : 'error', isAutoDismiss: true });
    load();
  };
  if (!pages.length) return <Text>{'No Confluence page makes a checkable statement about ' + key + '.'}</Text>;
  return (
    <Stack space="space.200">
      {wrong.length
        ? <SectionMessage appearance="warning" title={wrong.length + (wrong.length === 1 ? ' page is' : ' pages are') + ' out of date about ' + key}><Text>{wrong.length === 1 ? 'It says something Jira no longer agrees with. Readers of that page will act on the old fact.' : 'They say something Jira no longer agrees with. Readers of those pages will act on the old fact.'}</Text></SectionMessage>
        : <SectionMessage appearance="success" title={'Pages agree with Jira'}><Text>{pages.length + (pages.length === 1 ? ' page mentions ' + key + ' and still tells the truth.' : ' pages mention ' + key + ' and still tell the truth.')}</Text></SectionMessage>}
      {wrong.map((p) => (
        <Stack key={p.pageId} space="space.100">
          <Heading size="xsmall">{p.url ? <Link href={p.url} openNewTab>{p.title}</Link> : p.title}</Heading>
          {p.rows.filter((r) => r.result.verdict === 'disagree').map((r) => <ClaimCard key={r.id} row={r} busy={busy && busy.startsWith(p.pageId + ':' + r.id + ':') ? busy.split(':').pop() : false} onFix={(m) => fix(p, r, m)} />)}
        </Stack>
      ))}
      {right.length ? <Text size="small" color="color.text.subtlest">{'Also correct: ' + right.map((p) => p.title).join(', ')}</Text> : null}
      <Inline><Button appearance="subtle" spacing="compact" onClick={load}>Re-check</Button></Inline>
    </Stack>
  );
};

ForgeReconciler.render(<React.StrictMode><App /></React.StrictMode>);
