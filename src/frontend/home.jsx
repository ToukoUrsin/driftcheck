// Confluence app page: scan a space for pages that drifted from Jira, or build a demo on an empty site.
import React, { useEffect, useState } from 'react';
import ForgeReconciler, { Stack, Inline, Box, Heading, Text, Strong, Select, Label, LoadingButton, SectionMessage, DynamicTable, Link, Lozenge, xcss } from '@forge/react';
import { invoke } from '@forge/bridge';

const wrap = xcss({ maxWidth: '960px', padding: 'space.300' });
const panel = xcss({ borderColor: 'color.border', borderWidth: 'border.width', borderStyle: 'solid', borderRadius: 'border.radius.200', padding: 'space.200' });

const App = () => {
  const [pick, setPick] = useState(null);
  const [space, setSpace] = useState(null);
  const [scan, setScan] = useState(null);
  const [scanning, setScanning] = useState(false);
  const [proj, setProj] = useState(null);
  const [seedSpace, setSeedSpace] = useState(null);
  const [seed, setSeed] = useState(null);
  const [seeding, setSeeding] = useState(false);
  const [kbSpace, setKbSpace] = useState(null);
  const [kb, setKb] = useState(null);
  const [importing, setImporting] = useState(false);
  const [resolved, setResolved] = useState(null);
  useEffect(() => { invoke('pickers').then(setPick); invoke('recentlyResolved').then(setResolved); }, []);
  const runImport = async () => { setImporting(true); setKb(null); setKb(await invoke('importArticles', { spaceKey: kbSpace.value })); setImporting(false); };

  const spaceOpts = (pick?.spaces || []).map((s) => ({ label: s.name + ' (' + s.key + ')', value: s.key }));
  const projOpts = (pick?.projects || []).map((p) => ({ label: p.name + ' (' + p.key + ')', value: p.key }));

  const runScan = async () => { setScanning(true); setScan(null); setScan(await invoke('scanSpace', { spaceKey: space.value })); setScanning(false); };
  const runSeed = async () => { setSeeding(true); setSeed(null); setSeed(await invoke('seedDemo', { projectKey: proj.value, spaceKey: seedSpace.value })); setSeeding(false); };

  const rows = (scan?.pages || []).map((p) => ({
    key: p.pageId,
    cells: [
      { key: 't', content: p.url ? <Link href={p.url} openNewTab>{p.title}</Link> : p.title },
      { key: 'd', content: p.summary.disagree ? <Lozenge appearance={p.summary.serious ? 'removed' : 'moved'}>{p.summary.disagree + ' disagree'}</Lozenge> : <Lozenge appearance="success">matches</Lozenge> },
      { key: 'e', content: p.top[0] ? <Text size="small">{(p.top[0].result.key || p.top[0].keys[0]) + ': page "' + p.top[0].result.says + '" · Jira ' + p.top[0].result.jira}</Text> : <Text size="small">{p.summary.agree + (p.summary.agree === 1 ? ' statement checked, true' : ' statements checked, all true')}</Text> },
    ],
  }));

  return (
    <Box xcss={wrap}>
      <Stack space="space.300">
        <Stack space="space.100">
          <Heading size="large">Driftcheck</Heading>
          <Text>Confluence pages say things about Jira work: "DONE", "ships in 2.4", "owner: payments team", "due 12 Dec", "this is a known bug, no fix yet". Jira moves on and the page doesn't. Driftcheck reads those statements, checks each one against Jira, and fixes the page in one click.</Text>
        </Stack>
        <Box xcss={panel}>
          <Stack space="space.150">
            <Heading size="small">Try it on real Atlassian KB articles</Heading>
            <Text size="small" color="color.text.subtle">Copies a handful of public articles from confluence.atlassian.com (with their source links) into a space you choose. Each one tells readers a bug is open or still tracked; Atlassian's public Jira says otherwise. Open one and the banner shows it. Every doc set drifts; Atlassian's is the largest public one.</Text>
            <Inline space="space.100" alignBlock="end" shouldWrap>
              <Box xcss={xcss({ width: '320px' })}><Label labelFor="kbs">Space</Label><Select inputId="kbs" options={spaceOpts} value={kbSpace} onChange={setKbSpace} isLoading={!pick} placeholder="Choose a space" /></Box>
              <LoadingButton appearance="primary" isDisabled={!kbSpace} isLoading={importing} onClick={runImport}>Import articles</LoadingButton>
            </Inline>
            {kb?.error ? <SectionMessage appearance="error" title="Couldn't import"><Text>{kb.error}</Text></SectionMessage> : null}
            {kb && !kb.error ? (
              <Stack space="space.050">
                {kb.pages.map((p) => <Text key={p.id} size="small">{p.pageId ? <Link href={'/wiki/pages/viewpage.action?pageId=' + p.pageId} openNewTab>{p.title}</Link> : null}{p.error ? (p.title || p.id) + ': ' + p.error : p.existed ? ' (already here)' : ''}</Text>)}
              </Stack>
            ) : null}
          </Stack>
        </Box>
        <Box xcss={panel}>
          <Stack space="space.150">
            <Heading size="small">Check a space</Heading>
            <Text size="small" color="color.text.subtle">Checks the 25 most recently edited pages, as you (you only see what you can read).</Text>
            <Inline space="space.100" alignBlock="end" shouldWrap>
              <Box xcss={xcss({ width: '320px' })}><Label labelFor="sp">Space</Label><Select inputId="sp" options={spaceOpts} value={space} onChange={setSpace} isLoading={!pick} placeholder="Choose a space" /></Box>
              <LoadingButton appearance="primary" isDisabled={!space} isLoading={scanning} onClick={runScan}>Check pages</LoadingButton>
            </Inline>
            {scan?.error ? <SectionMessage appearance="error"><Text>{scan.error}</Text></SectionMessage> : null}
            {scan && !scan.error ? (
              <Stack space="space.100">
                <Text><Strong>{(scan.pages.filter((p) => p.summary.disagree).length) + ' of ' + scan.scanned + ' pages'}</Strong>{' say something Jira disagrees with. ' + scan.withClaims + ' make statements about Jira work.'}</Text>
                <DynamicTable head={{ cells: [{ key: 't', content: 'Page' }, { key: 'd', content: 'Against Jira' }, { key: 'e', content: 'Worst statement' }] }} rows={rows} emptyView="No page in this space makes a statement about Jira work." />
              </Stack>
            ) : null}
          </Stack>
        </Box>
        <Box xcss={panel}>
          <Stack space="space.150">
            <Heading size="small">Try it on demo data</Heading>
            <Text size="small" color="color.text.subtle">Creates 7 work items (labelled "Driftcheck demo") in a Jira project you choose, plus a release status page in a space you choose that has drifted from them on purpose. Works on an empty site. Delete them afterwards.</Text>
            <Inline space="space.100" alignBlock="end" shouldWrap>
              <Box xcss={xcss({ width: '260px' })}><Label labelFor="pj">Jira project</Label><Select inputId="pj" options={projOpts} value={proj} onChange={setProj} isLoading={!pick} placeholder="Project" /></Box>
              <Box xcss={xcss({ width: '260px' })}><Label labelFor="ss">Confluence space</Label><Select inputId="ss" options={spaceOpts} value={seedSpace} onChange={setSeedSpace} isLoading={!pick} placeholder="Space" /></Box>
              <LoadingButton isDisabled={!proj || !seedSpace} isLoading={seeding} onClick={runSeed}>Create demo</LoadingButton>
            </Inline>
            {seed?.error ? <SectionMessage appearance="error" title="Couldn't create the demo"><Text>{seed.error}</Text></SectionMessage> : null}
            {seed && !seed.error ? (
              <SectionMessage appearance="success" title="Demo ready">
                <Text>{'Created ' + seed.keys.join(', ') + ' and '}{seed.url ? <Link href={seed.url} openNewTab>{seed.title}</Link> : seed.title}{'. Open the page: the banner and the byline show what drifted.'}</Text>
                {(seed.notes || []).map((n) => <Text key={n} size="small">{n}</Text>)}
              </SectionMessage>
            ) : null}
          </Stack>
        </Box>
        {resolved?.items?.length ? (
          <Box xcss={panel}>
            <Stack space="space.100">
              <Heading size="small">Just resolved in Jira</Heading>
              <Text size="small" color="color.text.subtle">Work items resolved since Driftcheck was installed. Pages and KB articles that cite them may now be out of date: open the work item to see them in the "Docs vs Jira" panel.</Text>
              {resolved.items.map((i) => <Text key={i.key + i.at} size="small">{i.key + ' · ' + i.resolution + (i.fixVersions?.length ? ' in ' + i.fixVersions.join(', ') : '') + ' · ' + i.summary}</Text>)}
            </Stack>
          </Box>
        ) : null}
        {pick?.error ? <SectionMessage appearance="error"><Text>{pick.error}</Text></SectionMessage> : null}
      </Stack>
    </Box>
  );
};

ForgeReconciler.render(<React.StrictMode><App /></React.StrictMode>);
