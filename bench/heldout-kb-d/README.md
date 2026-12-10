# Held-out set D: today's Atlassian knowledge base (support.atlassian.com)

- Source: every knowledge-base article on support.atlassian.com listed in its kb.xml sitemaps (13,786 URLs), crawled 2026-12-10; kept the 1,907 whose body cites a work item on jira.atlassian.com. Tickets fetched from jira.atlassian.com the same day.
- Built by bench/support-set.mjs. A sentence enters only if its text appears nowhere in the earlier confluence.atlassian.com corpus (dev set, A, B, C), so most migrated copies drop out: 589 distinct new sentences, 338 citing at least one resolved ticket. All 338 are in this set (no sampling).
- Units: sentences that cite a key, and (new in this version of the method) key-less sentences that point back at the key cited just before them ("Since the bug has not been fixed yet"): 85 of the 338.
- Labels: written blind by fresh AI labellers (Claude Opus subagents) from rule.md (section 7 added for back-pointing sentences), committed before the method or the baseline ran on this set.
