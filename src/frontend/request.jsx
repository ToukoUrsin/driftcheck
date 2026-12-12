// Request sidebar (Jira Service Management, or any work item): KB articles linked on this request, checked against Jira
// for this customer's release, with a correction the agent can send and a fix for the article itself.
import React, { useEffect, useState } from 'react';
import ForgeReconciler, { useProductContext, Box, Stack, Inline, Text, Strong, Link, Lozenge, Spinner, SectionMessage, Button, LoadingButton, TextArea, Textfield, Label, xcss } from '@forge/react';
import { invoke, showFlag } from '@forge/bridge';

const card = xcss({ borderColor: 'color.border', borderWidth: 'border.width', borderStyle: 'solid', borderRadius: 'border.radius.200', padding: 'space.150', backgroundColor: 'elevation.surface' });
const quote = xcss({ borderLeftWidth: 'border.width.outline', borderLeftStyle: 'solid', borderLeftColor: 'color.border.danger', paddingLeft: 'space.100' });
const CUST = { 'needs-upgrade': ['removed', 'Still affected'], 'has-fix': ['success', 'Already has the fix'], 'no-fix-coming': ['moved', 'No fix coming'], 'check-rollout': ['inprogress', 'Resolved: check the rollout'], unknown: ['default', 'Release not stated'] };
const SRC = { site: 'Your KB', 'atlassian-confluence': 'Atlassian KB', 'atlassian-support': 'Atlassian KB' };
// rows that show the whole reply in the request sidebar (about 36 characters a line there), so it never stops mid-sentence
const rowsFor = (t) => Math.max(4, String(t || '').split('\n').reduce((n, p) => n + Math.max(1, Math.ceil(p.length / 36)), 0) + 1);

function StaleLine({ issueKey, article, s, onDone }) {
  const [text, setText] = useState(s.reply);
  const [busy, setBusy] = useState(null);
  const [sent, setSent] = useState(null);
  const [c0, c1] = CUST[s.customer.status] || CUST.unknown;
  const send = async (pub) => {
    setBusy(pub ? 'pub' : 'int');
    const r = await invoke('sendReply', { issueKey, text, public: pub });
    setBusy(null);
    if (r.ok) { setSent(pub ? (s.customer.status === 'unknown' ? 'Sent to the requester.' : 'Sent to the customer.') : 'Added as an internal note.'); showFlag({ id: 'dc-r-' + s.id, title: pub ? 'Reply sent' : 'Internal note added', type: 'success', isAutoDismiss: true }); }
    else showFlag({ id: 'dc-r-' + s.id, title: "Couldn't add the comment", description: r.reason || r.error, type: 'error', isAutoDismiss: true });
  };
  const fix = async (mode) => {
    setBusy(mode);
    const r = await invoke('fixRequestArticle', { issueKey, pageId: article.pageId, claimId: s.id, version: article.version, mode });
    setBusy(null);
    showFlag({ id: 'dc-f-' + s.id, title: r.ok ? 'Article fixed for everyone' : "Couldn't fix the article", description: r.ok ? r.summary : r.reason || r.error, type: r.ok ? 'success' : 'error', isAutoDismiss: true });
    if (r.ok) onDone();
  };
  const r = s.result;
  return (
    <Box xcss={card}>
      <Stack space="space.100">
        <Text size="small" color="color.text.subtlest">The article says</Text>
        {(s.quotes || [s.quote || s.context]).map((q, i) => <Box key={i} xcss={quote}><Text>{q}</Text></Box>)}
        <Inline space="space.075" alignBlock="center" shouldWrap>
          <Text size="small" color="color.text.subtlest">Jira says</Text>
          {s.issue?.url ? <Link href={s.issue.url} openNewTab>{r.key}</Link> : <Strong>{r.key}</Strong>}
          <Text><Strong>{r.jira}</Strong></Text>
        </Inline>
        <Inline space="space.075" alignBlock="center" shouldWrap>
          <Lozenge appearance={c0} isBold>{c1}</Lozenge>
          <Text size="small">{s.customer.line}</Text>
        </Inline>
        {sent ? <SectionMessage appearance="success"><Text>{sent}</Text></SectionMessage> : (
          <Stack space="space.075">
            <Label labelFor={'dc-reply-' + s.id}>Reply to the requester (edit before sending)</Label>
            <TextArea id={'dc-reply-' + s.id} value={text} onChange={(e) => setText(e.target.value)} resize="smart" minimumRows={rowsFor(text)} />
            <Inline space="space.100" shouldWrap>
              <LoadingButton appearance="primary" spacing="compact" isLoading={busy === 'pub'} onClick={() => send(true)}>Send reply</LoadingButton>
              <LoadingButton spacing="compact" isLoading={busy === 'int'} onClick={() => send(false)}>Add as internal note</LoadingButton>
            </Inline>
          </Stack>
        )}
        {article.editable ? (
          <Inline space="space.100" alignBlock="center" shouldWrap>
            <Text size="small" color="color.text.subtlest">Fix the article for everyone:</Text>
            <LoadingButton spacing="compact" isLoading={busy === 'rewrite'} onClick={() => fix('rewrite')}>Correct the line</LoadingButton>
            <LoadingButton spacing="compact" isLoading={busy === 'note'} onClick={() => fix('note')}>Add a dated note</LoadingButton>
          </Inline>
        ) : <Text size="small" color="color.text.subtlest">This is Atlassian's own article, so only the reply can be corrected here.</Text>}
      </Stack>
    </Box>
  );
}

const App = () => {
  const ctx = useProductContext();
  const key = ctx?.extension?.issue?.key;
  const [data, setData] = useState(null);
  const [ver, setVer] = useState('');
  const load = (v) => { setData(null); invoke('checkRequest', { issueKey: key, version: v || null }).then((d) => { setData(d); if (d?.customerVersion && !v) setVer(d.customerVersion.name); }); };
  useEffect(() => { if (key) load(); }, [key]);
  if (!data) return <Inline space="space.100" alignBlock="center"><Spinner size="small" /><Text>Reading the KB articles linked on this request…</Text></Inline>;
  if (data.error) return <SectionMessage appearance="error" title="Couldn't check this request"><Text>{data.error}</Text><Button onClick={() => load(ver)}>Try again</Button></SectionMessage>;
  const arts = data.articles || [];
  // the release box only matters when a flagged or cited work item has fix releases (an IT problem record has none)
  const versioned = data.versionFrom || arts.some((a) => [...(a.stale || []), ...(a.cited || [])].some((s) => s.customer && !['check-rollout', 'no-fix-coming'].includes(s.customer.status)));
  return (
    <Stack space="space.200">
      {versioned ? <Inline space="space.100" alignBlock="end" shouldWrap>
        <Stack space="space.050">
          <Label labelFor="dc-ver">Customer runs</Label>
          <Textfield id="dc-ver" value={ver} placeholder="e.g. 9.4.12" onChange={(e) => setVer(e.target.value)} width={120} />
        </Stack>
        <Button spacing="compact" onClick={() => load(ver)}>Re-check</Button>
        <Text size="small" color="color.text.subtlest">{data.versionFrom === 'request' ? 'Read from the request: ' + data.customerVersion.label : data.versionFrom === 'you' ? 'Set by you' : 'Not stated on the request'}</Text>
      </Inline> : null}
      {!arts.length ? <SectionMessage appearance="information" title="No KB article linked on this request"><Text>Driftcheck reads article links in the description and comments: this site's Confluence, confluence.atlassian.com and support.atlassian.com. When a reply links one with an out-of-date line, it leaves an internal note here.</Text></SectionMessage> : null}
      {data.stale ? <SectionMessage appearance="warning" title={data.stale === 1 ? 'A linked article is out of date on 1 Jira work item' : 'Linked articles are out of date on ' + data.stale + ' Jira work items'}><Text>Jira has moved on since the article was written. The requester will act on the old line unless you correct it.</Text></SectionMessage>
        : arts.length ? <SectionMessage appearance="success" title="No stale bug status found in the linked articles"><Text>{'Checked ' + arts.length + (arts.length === 1 ? ' article' : ' articles') + ' against Jira just now. Driftcheck reads only lines that name a bug key and call it open, tracked or known; in a blind test it found about half of the stale ones, so other lines may still be out of date.'}</Text></SectionMessage> : null}
      {arts.map((a) => (
        <Stack key={a.url} space="space.100">
          <Inline space="space.075" alignBlock="center" shouldWrap>
            <Lozenge>{SRC[a.source] || 'Article'}</Lozenge>
            <Link href={a.url} openNewTab>{a.title}</Link>
          </Inline>
          {a.error ? <Text size="small" color="color.text.subtlest">{"Couldn't read it: " + a.error}</Text> : null}
          {a.stale.map((s) => <StaleLine key={s.id} issueKey={key} article={a} s={s} onDone={() => load(ver)} />)}
          {!a.error && !a.stale.length ? <Text size="small">{a.checked ? a.checked + ' bug-state ' + (a.checked === 1 ? 'line agrees' : 'lines agree') + ' with Jira.' : 'No line on this page still calls a bug open.'}</Text> : null}
          {(a.cited || []).some((c) => c.customer && c.customer.status !== 'unknown') ? <Text size="small" color="color.text.subtlest">{'For this customer' + (data.customerVersion ? ' (' + data.customerVersion.label + ')' : '') + ':'}</Text> : null}
          {(a.cited || []).filter((c) => c.customer && c.customer.status !== 'unknown').map((c) => (
            <Inline key={c.key} space="space.075" alignBlock="center" shouldWrap>
              <Lozenge appearance={(CUST[c.customer.status] || CUST.unknown)[0]} isBold>{(CUST[c.customer.status] || CUST.unknown)[1]}</Lozenge>
              <Text size="small">{c.key + ' (' + c.jira + '): ' + c.customer.line}</Text>
            </Inline>
          ))}
        </Stack>
      ))}
    </Stack>
  );
};

ForgeReconciler.render(<React.StrictMode><App /></React.StrictMode>);
