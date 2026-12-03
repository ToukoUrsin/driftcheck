# Driftcheck

Confluence pages say things about Jira work: “DONE”, “ships in 2.4”, “owner: payments team”, “due 12 Dec”. Jira moves on and the page doesn’t. **Driftcheck** is an Atlassian Forge app for Confluence and Jira that finds the statements on a page that Jira contradicts, shows them where people read, and rewrites them in one click.

- **Live site and public demo:** https://hk-codegeist2026.fly.dev (check any public Apache wiki page against Apache Jira, live)
- **Install on your Atlassian site (Confluence + Jira):** [installation link](https://developer.atlassian.com/console/install/7b069556-5139-4f53-b3c3-00dc82417319?signature=AYABeFLTV8a5dMkrTF9R3EthBkIAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBJb5DD98aWQqDHTdvV1P8owAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDGhIgcEDIS2msU%2Fd5AIBEIA7iwk7etvFR5WcNHZc0AaTkdGRqdbPWpScmb1eOgBKpiGMuEXMwIW%2FeXyQeRFAda16P81%2BwTsJ6xdCZVsAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgHZZKHu2nNaFHVVj4uGdCpGAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMizXsKcwApfj76ldsAgEQgDsE1vHRha9Kv0FG8mFmLrZr86ALhGAF2z%2BMF%2FTS6ua4KSwE6P%2F7J%2FMqY2sL4cZ7fO%2FTZPNx00GK6eul6gAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEARcteSag8Z9BtkTVXh0CShkAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAxM9CaWgZ2sficS%2FaoCARCAO2EknXH65eBM2KzBVLmv%2FvS3VrSWjV8kWnTMUOwX%2Ff8F2Ogo7GzfTBOQ1tREIux7cwHW%2BV6Wh8CZcgMnAgAAAAAMAAAQAAAAAAAAAAAAAAAAAAOLqFSUtJDhNRNGcfiWR7f%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADJsHlbeMd4fdkyhr1gPHMdkPSNtJaqk7k%2BziXMgj90l6jvTywo7YHFHYHhOK%2FPnijIe8qeTxEJTvQY9ciZgvFGQKO8%3D&product=confluence&product=jira)
- **Every graded flag:** https://hk-codegeist2026.fly.dev/evidence

Built by Touko Ursin with AI agents (Claude).

## The number

On **2,082 public Apache wiki pages** (every Kafka release plan and KIP, every Flink FLIP on cwiki.apache.org), 710 pages make 1,727 checkable statements about tickets on issues.apache.org. Driftcheck flags **48 serious contradictions on 48 pages**. Every one was checked against the page and the ticket, one by one, by the builder (an AI agent, Claude) against one written rule, with ambiguous cases counted as wrong: **44 of 48 are right (92%)**; the 4 wrong ones are listed with reasons in [bench/precision-grades.json](bench/precision-grades.json) and on [/evidence](https://hk-codegeist2026.fly.dev/evidence).

How many pages would someone have to open to find those 44 confirmed contradictions? Two naive rules, on the same 710 pages:

| Rule | Pages flagged | Hold a confirmed contradiction | Misses | Names the line |
|---|---|---|---|---|
| Page not edited for 90+ days | 673 | 43 (6%) | 1 | no |
| A ticket on the page changed status after the page was last edited | 147 | 34 (23%) | 10 | no |
| **Driftcheck** | **48** | **44 (92%)** | n/a | yes |

The ground truth here is Driftcheck's own confirmed flags, so this measures how much reading each rule costs to reach the same findings, not recall. Recall is not measured: there is no list of every false line on these pages.

All figures are in [numbers.json](numbers.json), measured on the commit named inside it. Grading was done by the builder (an AI agent) reading each page statement and Jira issue; ambiguous cases count as wrong.

### Reproduce

```sh
node bench/fetch-apache.mjs data/apache          # public Confluence REST, ~2k pages
node bench/fetch-jira.mjs data/apache            # public Jira REST, the tickets those pages mention
node bench/measure.mjs data/apache 2026-12-03 > data/apache/results.json
node bench/summarize.mjs data/apache/results.json bench/precision-grades.json > numbers.json
```

The benchmark imports the same `core/` modules the Forge app runs. Pages and tickets change over time, so a later fetch gives slightly different counts.

## What it does in Atlassian

| Where | What you see |
|---|---|
| Confluence page banner (`confluence:pageBanner`) | “This page says 6 things Jira disagrees with”, with Review and fix. Hidden when the page agrees. |
| Confluence byline (`confluence:contentBylineItem`) | “6 statements disagree with Jira”, opens the report: page says vs Jira says, since when, the quoted line, and **Update page to match Jira** / **Update all**. |
| Confluence app page (`confluence:globalPage`) | Check a space (25 most recently edited pages), and **Try it on demo data** for an empty site. |
| Jira work item panel (`jira:issuePanel`) | “Docs vs Jira”: pages that now say something false about this work item, with the same one-click fix. |
| Rovo agent + skill (`rovo:agent`, `rovo:skill`) | Ask “is this page still true?”, “which pages contradict PAY-12?”, “scan space ENG”. |
| MCP (`rovo:mcp`) | The three actions (`check-confluence-page`, `find-pages-contradicting-work-item`, `scan-space-for-drift`) as MCP tools, for outside AI clients once a site admin turns on external MCP access for the app (a Forge preview feature). |

### Install

1. Open the [installation link](https://developer.atlassian.com/console/install/7b069556-5139-4f53-b3c3-00dc82417319?signature=AYABeFLTV8a5dMkrTF9R3EthBkIAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBJb5DD98aWQqDHTdvV1P8owAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDGhIgcEDIS2msU%2Fd5AIBEIA7iwk7etvFR5WcNHZc0AaTkdGRqdbPWpScmb1eOgBKpiGMuEXMwIW%2FeXyQeRFAda16P81%2BwTsJ6xdCZVsAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgHZZKHu2nNaFHVVj4uGdCpGAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMizXsKcwApfj76ldsAgEQgDsE1vHRha9Kv0FG8mFmLrZr86ALhGAF2z%2BMF%2FTS6ua4KSwE6P%2F7J%2FMqY2sL4cZ7fO%2FTZPNx00GK6eul6gAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEARcteSag8Z9BtkTVXh0CShkAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAxM9CaWgZ2sficS%2FaoCARCAO2EknXH65eBM2KzBVLmv%2FvS3VrSWjV8kWnTMUOwX%2Ff8F2Ogo7GzfTBOQ1tREIux7cwHW%2BV6Wh8CZcgMnAgAAAAAMAAAQAAAAAAAAAAAAAAAAAAOLqFSUtJDhNRNGcfiWR7f%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADJsHlbeMd4fdkyhr1gPHMdkPSNtJaqk7k%2BziXMgj90l6jvTywo7YHFHYHhOK%2FPnijIe8qeTxEJTvQY9ciZgvFGQKO8%3D&product=confluence&product=jira), pick your site, and select **both Confluence and Jira**.
2. In Confluence, open **Apps › Driftcheck**. On an empty site, use **Try it on demo data**: pick a Jira project and a space. It creates 7 work items labelled “Driftcheck demo” and a release status page that has drifted from them on purpose (creating versions 2.4/2.5 needs project admin; without it, the release claims are skipped).
3. Open the page: the banner and byline show the drift. Fix one claim, then open one of the work items in Jira to see the Docs vs Jira panel. Ask Rovo with the Driftcheck agent.

## How it works

1. **Find the claims** (`core/extract.js`). Parses Confluence storage format with source offsets. Claims come from tables with a status / release / owner / due / ticket column, status lozenges, two-column property tables, “Label: value” lines, plain sentences with exactly one ticket key (“PAY-12 shipped in 2.4”), and, weakly, the release in a page title.
2. **Ask Jira** (`src/lib/service.js`). Batch JQL by key, as the signed-in user (`asUser`), so nobody sees a ticket they couldn’t open. Pages that embed a work item are found from Jira’s “mentioned in” remote links plus CQL text search.
3. **Compare by meaning** (`core/compare.js`). Status categories and resolutions, not label strings: Won’t Fix / Won’t Do / Cancelled are “dropped”, Duplicate / Auto Closed are ignored, “partially done”, “accepted”, “approved”, “subsumed” are left alone. Release plans are judged against their own release. Versions are normalised (`v2.4.0` = `2.4`). Severity 3 = done vs not done, dropped, wrong release; 2 = owner, date, title-implied release, a release Jira doesn't have, an open umbrella ticket called done, "merged" vs an open ticket. A title-implied release is not flagged when the row itself names Jira's release ("most of it shipped in 3.6"). On Server/Data Center sites user mentions can't be matched to Jira users, so owner checks there are "can't check".
4. **Fix in place** (`core/fix.js`). Rewrites the status lozenge (with matching colour), version text, user mention or date exactly where it sits, then saves a new page version with the message “Driftcheck: … (matched to Jira)”. It refuses if the page changed since you looked. Sentences are flagged but never rewritten.

No language model is involved in any decision, and the app stores nothing. Rovo uses the actions; the answers come from the same deterministic check.

```
core/        extractor, comparator, fixer (pure JS, shared by app, benchmark, demo site)
src/         Forge app: resolvers, Rovo actions, UI Kit frontends (byline, banner, home, issue panel)
skills/      Rovo skill
bench/       Apache benchmark: fetch, measure, summarize, grades
web/         public site + live Apache demo (Node, no dependencies), deployed on Fly.io
test/        node --test test/core.test.mjs
```

## Who it's for

A release manager before a go/no-go, or anyone reading a status page: the Jira macro on a page shows a ticket's live status, but the words people typed around it (a Status column, "ships in 2.4", "owner: Ana", "due 12 Dec") don't move. Driftcheck checks those words.

## Real and synthetic data

- **Real:** the benchmark and the public demo use live public data from cwiki.apache.org and issues.apache.org. Nothing is changed there; the demo only reads.
- **Synthetic:** the “Try it on demo data” page and work items are made up and labelled “Driftcheck demo” in their titles and in an info panel on the page. Screenshots and video of the Atlassian surfaces use that synthetic data on a test site.

## Limits

- It checks statements tied to a ticket key. A sentence about work with no key (“checkout ships next week”) is out of scope.
- Free-text statuses are mapped with rules. Unusual status words land in “can’t check” rather than being guessed.
- Sometimes the page is right and the flag is not. Of the 4 wrong Apache flags: 1 page keeps a template's ticket and release, 1 new proposal links an old closed ticket as background, 1 ticket's status in Jira is out of date, and 1 is a backport where page and Jira each name a different correct release. Driftcheck shows both sides and only rewrites when a person clicks.
- Shown but not counted as serious: an open umbrella ticket (it has sub-tasks or "umbrella" in its title) that the page calls done or that shipped parts in the page's release, a page saying "merged" about a ticket left open (often open for other branches), a release the Jira project doesn't have (usually renamed, e.g. Kafka 0.8.3 became 0.9.0.0), a rejected proposal whose ticket was done another way, a ticket closed as “Later”, owner and due-date mismatches, releases implied only by a page title.
- Recall is not measured; the precision grades were done by the builder (an AI agent), one written rule, ambiguous counts as wrong.
- Space scan checks the 25 most recently edited pages per run to stay inside Forge time limits.
- Data Center is not supported; Forge is Cloud only.

## Development

```sh
npm install
node --test test/core.test.mjs
forge deploy -e development && forge install
```

## Licence

MIT. See [LICENSE](LICENSE).
