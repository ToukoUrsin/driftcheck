// Shared UI Kit pieces: the "page says / Jira says" card and the page report.
import React, { useEffect, useState } from 'react';
import { Box, Stack, Inline, Text, Strong, Lozenge, Link, LoadingButton, Button, SectionMessage, Spinner, Tabs, TabList, Tab, TabPanel, xcss } from '@forge/react';
import { invoke, router, showFlag } from '@forge/bridge';

const card = xcss({ borderColor: 'color.border', borderWidth: 'border.width', borderStyle: 'solid', borderRadius: 'border.radius.200', padding: 'space.150', backgroundColor: 'elevation.surface' });
const quote = xcss({ borderLeftWidth: 'border.width.outline', borderLeftStyle: 'solid', borderLeftColor: 'color.border', paddingLeft: 'space.100' });

const KIND = { status: 'Status', version: 'Release', owner: 'Owner', date: 'Date', 'bug state': 'Bug state' };
const APPEAR = { done: 'success', indeterminate: 'inprogress', new: 'default', dropped: 'removed', blocked: 'removed' };

export function StatusLozenge({ issue }) {
  if (!issue) return null;
  return <Lozenge appearance={APPEAR[issue.category] || 'default'}>{issue.status}</Lozenge>;
}

/** One statement: what the page says next to what Jira says, and the fix. */
export function ClaimCard({ row, onFix, busy, showFix = true }) {
  const rewritable = row.kb && ['says-open-but-fixed', 'says-tracked-but-closed-unfixed'].includes(row.result.kind);
  const r = row.result;
  const key = r.key || row.keys[0];
  const disagree = r.verdict === 'disagree';
  return (
    <Box xcss={card}>
      <Stack space="space.100">
        <Inline space="space.100" alignBlock="center" shouldWrap>
          {row.issue?.url ? <Link href={row.issue.url} openNewTab>{key}</Link> : <Text><Strong>{key}</Strong></Text>}
          <Text>{row.issue?.summary || ''}</Text>
          <StatusLozenge issue={row.issue} />
        </Inline>
        <Inline space="space.400" shouldWrap>
          <Stack space="space.050">
            <Text size="small" color="color.text.subtlest">{'This page says (' + (KIND[row.kind] || row.kind).toLowerCase() + ')'}</Text>
            <Text><Strong>{String(r.says ?? row.value)}</Strong></Text>
          </Stack>
          <Stack space="space.050">
            <Text size="small" color="color.text.subtlest">Jira says</Text>
            <Text><Strong>{disagree ? r.jira : 'Same'}</Strong></Text>
          </Stack>
        </Inline>
        {row.context ? <Box xcss={quote}><Text size="small" color="color.text.subtle">{row.context}</Text></Box> : null}
        {row.kb && disagree && (r.why || r.applies) ? <Text size="small">{[r.why, r.applies].filter(Boolean).join(' ')}</Text> : null}
        {disagree && showFix ? (
          row.fixable
            ? (rewritable
              ? <Inline space="space.100"><LoadingButton appearance="primary" spacing="compact" isLoading={busy === 'rewrite' || busy === true} onClick={() => onFix('rewrite')}>Rewrite the line</LoadingButton><LoadingButton spacing="compact" isLoading={busy === 'note'} onClick={() => onFix('note')}>Add a note instead</LoadingButton></Inline>
              : <Inline><LoadingButton appearance="primary" spacing="compact" isLoading={!!busy} onClick={() => onFix('note')}>{row.kb ? 'Add a fixed-in note' : 'Update page to match Jira'}</LoadingButton></Inline>)
            : <Text size="small" color="color.text.subtlest">This is written in a sentence, so Driftcheck won't rewrite it. Edit the page to fix it.</Text>
        ) : null}
      </Stack>
    </Box>
  );
}

/** Full report for one Confluence page. */
export function PageReport({ pageId, compact = false }) {
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(null);
  const [note, setNote] = useState(null);
  const load = () => { setData(null); invoke('checkPage', pageId ? { pageId } : {}).then(setData); };
  useEffect(load, [pageId]);

  if (!data) return <Inline space="space.100" alignBlock="center"><Spinner size="small" /><Text>Checking this page against Jira…</Text></Inline>;
  if (data.error) return <SectionMessage appearance="error" title="Couldn't check this page"><Text>{data.error}</Text><Button onClick={load}>Try again</Button></SectionMessage>;

  const dis = data.rows.filter((r) => r.result.verdict === 'disagree');
  const agree = data.rows.filter((r) => r.result.verdict === 'agree');
  const unk = data.rows.filter((r) => r.result.verdict === 'unknown');
  const fixableCount = dis.filter((r) => r.fixable).length;

  const fix = async (row, mode = 'note') => {
    setBusy(row.id + ':' + mode); setNote(null);
    const res = await invoke('fixClaim', { pageId: data.pageId, claimId: row.id, version: data.version, mode });
    setBusy(null);
    if (res.ok) {
      showFlag({ id: 'dc-fix-' + row.id, title: 'Page updated', description: res.summary, type: 'success', isAutoDismiss: true });
      setNote({ ok: true, text: 'Updated: ' + res.summary + '. Reloading the page…' });
      setTimeout(() => router.reload(), 1800);
    } else setNote({ ok: false, text: res.reason || res.error });
  };
  const fixAll = async () => {
    setBusy('all'); setNote(null);
    const res = await invoke('fixAll', { pageId: data.pageId });
    setBusy(null);
    setNote(res.fixed?.length ? { ok: true, text: 'Updated ' + res.fixed.length + ': ' + res.fixed.join('; ') + '. Reloading the page…' } : { ok: false, text: res.reason || res.error || 'Nothing to fix.' });
    if (res.fixed?.length) setTimeout(() => router.reload(), 1800); else load();
  };

  if (!data.rows.length) {
    return (
      <SectionMessage appearance="information" title="No statements about Jira work on this page">
        <Text>Driftcheck reads status lozenges, Status / Release / Owner / Due columns and "Label: value" lines next to Jira work items, sentences like "ABC-12 is done" or "shipped in 2.4", and bug-state lines in knowledge-base articles like "this is a known bug tracked in JRASERVER-123".</Text>
      </SectionMessage>
    );
  }

  return (
    <Stack space="space.200">
      {dis.length
        ? <SectionMessage appearance="warning" title={dis.length + (dis.length === 1 ? ' statement on this page disagrees' : ' statements on this page disagree') + ' with Jira'}>
            <Text>{'Checked ' + (dis.length + agree.length) + ' statement' + (dis.length + agree.length === 1 ? '' : 's') + ' about Jira work items just now. Jira is the record; the page is out of date.'}</Text>
          </SectionMessage>
        : <SectionMessage appearance="success" title="This page matches Jira"><Text>{'All ' + agree.length + ' statements about Jira work items are still true.'}</Text></SectionMessage>}
      {note ? <SectionMessage appearance={note.ok ? 'success' : 'error'}><Text>{note.text}</Text>{note.ok ? <Button spacing="compact" onClick={() => router.reload()}>Reload page</Button> : null}</SectionMessage> : null}
      <Tabs id="dc-tabs">
        <TabList>
          <Tab>{'Disagree (' + dis.length + ')'}</Tab>
          <Tab>{'Agree (' + agree.length + ')'}</Tab>
          <Tab>{"Can't check (" + unk.length + ')'}</Tab>
        </TabList>
        <TabPanel>
          <Stack space="space.150">
            {fixableCount > 1 ? <Inline><LoadingButton isLoading={busy === 'all'} onClick={fixAll}>{'Fix all ' + fixableCount + ' to match Jira'}</LoadingButton></Inline> : null}
            {dis.length > fixableCount ? <Text>{(dis.length - fixableCount) + (dis.length - fixableCount === 1 ? ' is' : ' are') + ' in a sentence or has no single right value, so ' + (dis.length - fixableCount === 1 ? 'it needs' : 'they need') + ' a manual edit.'}</Text> : null}
            {dis.map((r) => <ClaimCard key={r.id} row={r} busy={busy && busy.startsWith(r.id + ':') ? busy.slice(r.id.length + 1) : false} onFix={(m) => fix(r, m)} />)}
            {!dis.length ? <Text>Nothing to fix.</Text> : null}
          </Stack>
        </TabPanel>
        <TabPanel><Stack space="space.150">{agree.map((r) => <ClaimCard key={r.id} row={r} showFix={false} />)}</Stack></TabPanel>
        <TabPanel>
          <Stack space="space.100">
            {unk.map((r) => <Text key={r.id} size="small">{(r.result.key || r.keys.join(', ')) + ' · ' + (KIND[r.kind] || r.kind) + ' "' + r.value + '": ' + (r.result.why || 'not comparable')}</Text>)}
          </Stack>
        </TabPanel>
      </Tabs>
      {!compact ? <Inline space="space.100" alignBlock="center"><Text size="small" color="color.text.subtlest">{'Checked ' + new Date(data.checkedAt).toLocaleTimeString()}</Text><Button appearance="subtle" spacing="compact" onClick={load}>Re-check</Button></Inline> : null}
    </Stack>
  );
}
