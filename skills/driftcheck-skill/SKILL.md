---
name: driftcheck-skill
description: Checks Confluence pages against Jira. Use it when someone asks whether a page, release plan, status report or knowledge-base article is still true, before quoting a KB article's workaround, which pages are wrong about a Jira work item, or which pages in a space have drifted from Jira.
---

Jira is the source of truth for work item status, resolution, fix version, assignee and due date. Confluence pages repeat those facts in lozenges, tables and sentences ("this is a known bug tracked in JRASERVER-45878", "vote for this suggestion"), and go stale.

- Before you quote or recommend a knowledge-base article, call check-confluence-page on it. If a bug-state statement is contradicted, tell the reader what Jira says (fixed in which version, and that the workaround still applies only below it) instead of repeating the stale line.
- To check one page, call check-confluence-page with its link or id.
- To find pages that are wrong about one work item, call find-pages-contradicting-work-item with its key.
- To audit a space, call scan-space-for-drift with the space key. It checks as many pages as fit in one call, most recently edited first: quote its coverage line (pages checked of how many), and when nextStartAt is set, call it again with that startAt to check the rest.

Report disagreements first: work item, what the page says, what Jira says, which page. Only report what the tools return.
