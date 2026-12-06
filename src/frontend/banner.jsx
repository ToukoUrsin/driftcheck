// Page banner: says nothing when the page agrees with Jira; warns (with the report one click away) when it doesn't.
import React, { useEffect, useState } from 'react';
import ForgeReconciler, { useProductContext, SectionMessage, SectionMessageAction, Text } from '@forge/react';
import { invoke, view } from '@forge/bridge';
import { PageReport } from './components.jsx';

const App = () => {
  const ctx = useProductContext();
  const id = ctx?.extension?.content?.id;
  const [data, setData] = useState(null);
  const [open, setOpen] = useState(false);
  useEffect(() => { if (id) invoke('checkPage', { pageId: id }).then(setData); }, [id]);
  useEffect(() => { if (data && (data.error || !data.summary?.disagree)) view.close().catch(() => {}); }, [data]);
  if (!data || data.error || !data.summary?.disagree) return null;
  if (open) return <PageReport pageId={id} compact />;
  const n = data.summary.disagree;
  const first = data.rows.find((r) => r.result.verdict === 'disagree');
  return (
    <SectionMessage appearance="warning" title={first.kb ? (first.result.kind === 'says-open-but-fixed' ? 'This article calls a bug open. Jira says it was fixed.' : 'This article says a bug is still being tracked. Jira closed it.') + (n > 1 ? ' (' + n + ' statements)' : '') : 'This page says ' + n + (n === 1 ? ' thing' : ' things') + ' Jira disagrees with'}
      actions={[<SectionMessageAction key="r" onClick={() => setOpen(true)}>Review and fix</SectionMessageAction>, <SectionMessageAction key="d" onClick={() => view.close()}>Dismiss</SectionMessageAction>]}>
      <Text>{first.kb ? (first.result.key + ': ' + first.result.jira + '. ' + (first.result.applies || '')) : ((first.result.key || first.keys[0]) + ': page says "' + first.result.says + '", Jira says ' + first.result.jira + (n > 1 ? ', and ' + (n - 1) + ' more.' : '.'))}</Text>
    </SectionMessage>
  );
};

ForgeReconciler.render(<React.StrictMode><App /></React.StrictMode>);
