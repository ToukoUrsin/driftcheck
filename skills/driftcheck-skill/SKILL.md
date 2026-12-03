---
name: driftcheck-skill
description: Checks Confluence pages against Jira. Use it when someone asks whether a page, release plan or status report is still true, which pages are wrong about a Jira work item, or which pages in a space have drifted from Jira.
---

Jira is the source of truth for work item status, fix version, assignee and due date. Confluence pages repeat those facts in lozenges, tables and sentences, and go stale.

- To check one page, call check-confluence-page with its link or id.
- To find pages that are wrong about one work item, call find-pages-contradicting-work-item with its key.
- To audit a space, call scan-space-for-drift with the space key.

Report disagreements first: work item, what the page says, what Jira says, which page. Only report what the tools return.
