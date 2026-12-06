# Held-out set: Atlassian docs/KB sentences that cite a work item on jira.atlassian.com

- Source: every page on confluence.atlassian.com found by CQL text search for 11 public Jira project keys (3,536 pages), fetched 2026-12-06; tickets fetched from jira.atlassian.com REST the same day (bench/fetch-atlassian.mjs).
- Dev set (used to build the method): the 488 pages from the first probe. Held out: every other page (2,756 pages, 4,042 key-citing sentences).
- This set: 600 sentences drawn uniformly (seeded hash) from held-out sentences that cite at least one ticket that Jira shows as resolved (a sentence citing only unresolved tickets cannot be stale in the sense measured here).
- Labels: written blind by fresh AI subagents (Claude Opus) from rule.md, before the method was run on any held-out page. Committed in labels.jsonl before bench/measure-kb.mjs was first run.
