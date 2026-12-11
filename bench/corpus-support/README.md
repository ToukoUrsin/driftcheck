# Atlassian's live knowledge base, checked (support.atlassian.com)

- Crawl: every URL in support.atlassian.com's kb.xml sitemaps (13,786), fetched 2026-12-10; 1,907 articles cite a work item on jira.atlassian.com (supcrawl). Tickets fetched 2026-12-11.
- bench/support-scan.mjs runs the Forge app's own KB check (core/kbcheck.js, commit 962bbc4) over every article: scan.json.
- Every flagged line (247) was then graded blind by fresh AI labellers (5 Claude Opus subagents) with bench/heldout-kb-d/rule.md, seeing the sentence, its page and the ticket but not the method's reason: grade-labels.jsonl.
