# Driftcheck

Confluence pages and KB articles say things about Jira work: “this is a known bug, tracked at JRASERVER-45878”, “DONE”, “ships in 2.4”. Jira moves on and the page doesn’t. **Driftcheck** is an Atlassian Forge app for Confluence and Jira that finds the statements Jira contradicts, shows them where people read (and where Rovo reads), and fixes them in one click.

Every doc set drifts; Atlassian’s is public, so that is where we measured it.

- **Live site:** https://hk-codegeist2026.fly.dev (paste any confluence.atlassian.com or support.atlassian.com article; it is checked against jira.atlassian.com, live)
- **The wall:** https://hk-codegeist2026.fly.dev/wall (all 170 statements still live in Atlassian’s docs that its Jira contradicts, each with every place it appears and links to the article and the work item)
- **Install on your Atlassian site (Confluence + Jira):** [installation link](https://developer.atlassian.com/console/install/7b069556-5139-4f53-b3c3-00dc82417319?signature=AYABeFLTV8a5dMkrTF9R3EthBkIAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBJb5DD98aWQqDHTdvV1P8owAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDGhIgcEDIS2msU%2Fd5AIBEIA7iwk7etvFR5WcNHZc0AaTkdGRqdbPWpScmb1eOgBKpiGMuEXMwIW%2FeXyQeRFAda16P81%2BwTsJ6xdCZVsAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgHZZKHu2nNaFHVVj4uGdCpGAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMizXsKcwApfj76ldsAgEQgDsE1vHRha9Kv0FG8mFmLrZr86ALhGAF2z%2BMF%2FTS6ua4KSwE6P%2F7J%2FMqY2sL4cZ7fO%2FTZPNx00GK6eul6gAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEARcteSag8Z9BtkTVXh0CShkAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAxM9CaWgZ2sficS%2FaoCARCAO2EknXH65eBM2KzBVLmv%2FvS3VrSWjV8kWnTMUOwX%2Ff8F2Ogo7GzfTBOQ1tREIux7cwHW%2BV6Wh8CZcgMnAgAAAAAMAAAQAAAAAAAAAAAAAAAAAAOLqFSUtJDhNRNGcfiWR7f%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADJsHlbeMd4fdkyhr1gPHMdkPSNtJaqk7k%2BziXMgj90l6jvTywo7YHFHYHhOK%2FPnijIe8qeTxEJTvQY9ciZgvFGQKO8%3D&product=confluence&product=jira)
- **Numbers:** [numbers.json](numbers.json) (key `kb`; the top level is the [earlier Apache benchmark](#earlier-version-apache-wiki)) · held-out sets: [A](bench/heldout-kb) · [B](bench/heldout-kb-b) · [C](bench/heldout-kb-c) · corpus: [wall.json](bench/corpus-kb/wall.json), [model double-check](bench/corpus-kb/model-check.jsonl), [live check](bench/corpus-kb/live-check.json)

Built by Touko Ursin with AI agents (Claude).

## The Atlassian docs number

Driftcheck read **3,536 public Atlassian doc and KB articles** on confluence.atlassian.com and checked the **5,060 sentences** that cite a work item against jira.atlassian.com. It flagged 418. A second, independent check (one Claude Opus 5.5 call per flag, given the sentence, the article and the ticket) agreed on 369. **345 of those, on 333 articles, are still live today** (2026-12-06): 213 say a bug is open or not fixed while Jira says it was fixed, 128 say it is being tracked while Jira closed it with no fix coming, 4 name the wrong fix version. Atlassian moved 173 of those articles to support.atlassian.com; 149 of the moved copies still say it. Many of the 345 are one sentence copied into every version of a product’s docs (one Crowd sentence is live in 31 doc versions, the CSV line in 29): they are **170 distinct statements** about 161 work items. Customers have cast 7,694 votes on those 161 work items on jira.atlassian.com ([votes.json](bench/corpus-kb/votes.json)).

How often is it right? Three held-out sets of sentences drawn at random, each labelled STALE / OK / UNSURE by fresh Claude Opus 5.5 agents (sentence, page and ticket in front of them) under a rule committed before Driftcheck ran. Set C was never looked at before one blind run of the frozen method (commit 42c2642):

| Set C (blind, frozen) | Precision | Recall | Cost |
|---|---|---|---|
| **Driftcheck** | **27 of 31 (87%)** | 27 of 63 (43%) | free, deterministic, no model |
| One Claude Opus 5.5 call per sentence | 44 of 65 (68%) | 44 of 63 (70%) | one model call per sentence |
| Both agree (how the 345 were built) | 115 of 117 (98%) across A+B+C | 115 of 275 (42%) across A+B+C | one call per flag |

Driftcheck misses more than a model does (it reads only sentences that say a bug is open, tracked, pending or known), and when it flags something it is rarely wrong. All figures, with 95% bootstrap intervals and the blind and current-commit runs of sets A and B, are in [numbers.json](numbers.json) under `kb`, measured on the commit named there.

```sh
node bench/fetch-atlassian.mjs data/atlassian && node bench/numbers-kb.mjs data/atlassian > kb-numbers.json
```

## What it does with a KB article

- **Banner:** “This article calls a bug open. Jira says it was fixed.” with the fix version and who still needs the workaround (“Readers on Jira 11.2 have the fix.”).
- **Rewrite the line, or add a note:** on a KB line that calls a fixed bug open (or still tracks a bug closed without a fix), **Rewrite the line** swaps that sentence for what Jira says, e.g. “JRASERVER-45878 (CSV importer doesn't import 'Select List (cascading)' field data correctly) was fixed in 9.1.0.”, followed by a dated “rewritten to match Jira” marker. When the sentence says more than the bug state (a lead-in to a list, a long explanation), it adds a dated note under the line instead. **Add a note instead** always keeps the wording. Each fix saves a page version saying why; nothing else on the page changes.
- **Rovo:** the Driftcheck agent and skill check an article against Jira before passing on its workaround (“Can I trust this KB article, or is the bug it describes fixed?”). Rovo lists the agent once per installed product (Confluence and Jira); both entries are the same agent.
- **Just resolved in Jira:** when a work item is resolved, the app lists it, so the articles that cite it can be fixed the same day.
- **Try it on real Atlassian KB articles:** the app page copies eight real articles (with their source links) into a space you choose, or 40 from the wall (Jira, Jira Service Management, Confluence, Bitbucket, Bamboo, Crowd).
- **Fix a whole space:** the app page checks every page in a space (up to 500, one short call per page, live counters), lists each statement Jira contradicts, then **Fix N stale lines on M articles** asks once: **Rewrite** (short bug-state lines rewritten to match Jira, the rest noted) or **Add notes only**. One page version per article; pages edited since the check are skipped. On a test space of the 40 real wall articles: 47 lines on 40 articles, 12 rewritten and 35 noted, and a re-check finds every stale line rewritten or noted.

## What it does in Atlassian

| Where | What you see |
|---|---|
| Confluence page banner (`confluence:pageBanner`) | “This page says 6 things Jira disagrees with”, with Review and fix. Hidden when the page agrees. |
| Confluence byline (`confluence:contentBylineItem`) | “6 statements disagree with Jira”, opens the report: page says vs Jira says, since when, the quoted line, and **Update page to match Jira** / **Update all**. |
| Confluence app page (`confluence:globalPage`) | **Try it on real Atlassian KB articles** (copies eight real articles, or 40 from the wall, with source links, into a space you pick), **Fix a whole space** (checks every page, up to 500, then rewrites or notes every stale KB line in one click), and **Try it on demo data** (synthetic release page and work items) for the release-plan checks. |
| Jira work item panel (`jira:issuePanel`) | “Docs vs Jira”: pages that now say something false about this work item, with the same one-click fix. |
| Rovo agent + skill (`rovo:agent`, `rovo:skill`) | Ask “is this page still true?”, “which pages contradict PAY-12?”, “scan space ENG”. |
| MCP (`rovo:mcp`) | The three actions (`check-confluence-page`, `find-pages-contradicting-work-item`, `scan-space-for-drift`) as MCP tools, for outside AI clients once a site admin turns on external MCP access for the app (a Forge preview feature). |

### Install

1. Open the [installation link](https://developer.atlassian.com/console/install/7b069556-5139-4f53-b3c3-00dc82417319?signature=AYABeFLTV8a5dMkrTF9R3EthBkIAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBJb5DD98aWQqDHTdvV1P8owAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDGhIgcEDIS2msU%2Fd5AIBEIA7iwk7etvFR5WcNHZc0AaTkdGRqdbPWpScmb1eOgBKpiGMuEXMwIW%2FeXyQeRFAda16P81%2BwTsJ6xdCZVsAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgHZZKHu2nNaFHVVj4uGdCpGAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMizXsKcwApfj76ldsAgEQgDsE1vHRha9Kv0FG8mFmLrZr86ALhGAF2z%2BMF%2FTS6ua4KSwE6P%2F7J%2FMqY2sL4cZ7fO%2FTZPNx00GK6eul6gAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEARcteSag8Z9BtkTVXh0CShkAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAxM9CaWgZ2sficS%2FaoCARCAO2EknXH65eBM2KzBVLmv%2FvS3VrSWjV8kWnTMUOwX%2Ff8F2Ogo7GzfTBOQ1tREIux7cwHW%2BV6Wh8CZcgMnAgAAAAAMAAAQAAAAAAAAAAAAAAAAAAOLqFSUtJDhNRNGcfiWR7f%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADJsHlbeMd4fdkyhr1gPHMdkPSNtJaqk7k%2BziXMgj90l6jvTywo7YHFHYHhOK%2FPnijIe8qeTxEJTvQY9ciZgvFGQKO8%3D&product=confluence&product=jira), pick your site, and select **both Confluence and Jira**.
2. In Confluence, open **Apps › Driftcheck › Try it on real Atlassian KB articles**, pick a space and click **Import articles**. Eight real Atlassian doc and KB articles are copied in, each with its source link.
3. Open one (e.g. “Commonly asked CSV questions and known issues”): the banner shows what Atlassian’s Jira says. **Review and fix › Rewrite the line**. In Rovo, pick the Driftcheck agent (Rovo lists it once per installed product; both are the same agent) and ask “Can I trust this KB article, or is the bug it describes fixed?”.
4. A whole KB: **Import 40 real articles from the wall** into an empty space, then **Fix a whole space › Check every article › Fix N stale lines › Rewrite**. Check again: every stale line is rewritten or noted.
5. Your own Jira: write a page that says “This is a known bug, tracked in KEY-1” for a work item in one of your projects, resolve the work item with a fix version, then open the page (banner) or the work item (Docs vs Jira panel). We do this with Driftcheck’s own bugs: project DCK and the article “Known issues in Driftcheck” on our test site (DCK-1, fixed in 3.7.0).
6. Optional: **Try it on demo data** creates 7 work items labelled “Driftcheck demo” and a release page that has drifted from them on purpose; open a work item to see the Docs vs Jira panel.

## How it works

1. **Find the claims** (`core/extract.js`). Parses Confluence storage format with source offsets. Claims come from tables with a status / release / owner / due / ticket column, status lozenges, two-column property tables, “Label: value” lines, plain sentences with exactly one ticket key (“PAY-12 shipped in 2.4”), and, weakly, the release in a page title.
2. **Ask Jira** (`src/lib/service.js`). Batch JQL by key, as the signed-in user (`asUser`), so nobody sees a ticket they couldn’t open. Pages that embed a work item are found from Jira’s “mentioned in” remote links plus CQL text search.
3. **Compare by meaning** (`core/compare.js`). Status categories and resolutions, not label strings: Won’t Fix / Won’t Do / Cancelled are “dropped”, Duplicate / Auto Closed are ignored, “partially done”, “accepted”, “approved”, “subsumed” are left alone. Release plans are judged against their own release. Versions are normalised (`v2.4.0` = `2.4`). Severity 3 = done vs not done, dropped, wrong release; 2 = owner, date, title-implied release, a release Jira doesn't have, an open umbrella ticket called done, "merged" vs an open ticket. A title-implied release is not flagged when the row itself names Jira's release ("most of it shipped in 3.6"). On Server/Data Center sites user mentions can't be matched to Jira users, so owner checks there are "can't check".
4. **Fix in place** (`core/fix.js`). Rewrites the status lozenge (with matching colour), version text, user mention or date exactly where it sits, then saves a new page version with the message “Driftcheck: … (matched to Jira)”. It refuses if the page changed since you looked. A KB sentence is rewritten only when it is just the bug-state statement (16 words or fewer besides the bug title, not a list lead-in, tags balanced); otherwise it gets a dated note. Release-plan sentences are flagged but never rewritten.

No language model is involved in any decision, and the app stores no page content. Rovo uses the actions; the answers come from the same deterministic check.

```
core/        extractor, comparator, fixer (pure JS, shared by app, benchmark, demo site)
src/         Forge app: resolvers, Rovo actions, UI Kit frontends (byline, banner, home, issue panel)
skills/      Rovo skill
bench/       Apache benchmark: fetch, measure, summarize, grades
web/         public site + live Apache demo (Node, no dependencies), deployed on Fly.io
test/        node --test test/core.test.mjs
```

## Who it's for

Support teams and KB owners first: a KB article that says “this is a known bug, tracked at …” sends customers and agents (human or Rovo) to a workaround long after Jira shipped the fix. Then release managers and anyone reading a status page: the Jira macro shows a ticket's live status, but the words people typed around it (a Status column, "ships in 2.4", "due 12 Dec") don't move. Driftcheck checks those words.

## Real and synthetic data

- **Real:** the Atlassian numbers, the wall and the live check use public articles on confluence.atlassian.com and support.atlassian.com and work items on jira.atlassian.com; the Apache demo uses cwiki.apache.org and issues.apache.org. Nothing is changed there; the site only reads. The Confluence and Rovo screens in the video and on the site show real Atlassian articles copied into a test site by the importer.
- **Synthetic:** the “Try it on demo data” page and work items are made up and labelled “Driftcheck demo”. The Jira “Docs vs Jira” panel screenshot on the site and in the video uses Driftcheck’s own real project (DCK) and support article instead.

## Limits

- It checks statements tied to a ticket key. A sentence about work with no key (“checkout ships next week”) is out of scope.
- Free-text statuses are mapped with rules. Unusual status words land in “can’t check” rather than being guessed.
- Sometimes the page is right and the flag is not (for example a backport where page and Jira each name a different correct release). Driftcheck shows both sides and only rewrites when a person clicks.
- Atlassian docs: recall on blind set C is 27 of 63 (43%); Driftcheck reads only sentences that say a cited bug is open, tracked, pending or known. Labels are from Claude Opus 5.5 agents, not people.
- The Rovo space scan checks the 20 most recently edited pages per run to stay inside Forge time limits. The app page's **Fix a whole space** checks up to 500 pages, one resolver call per page, driven from the browser. Bulk notes cover KB bug-state lines only; status, release, owner and date fixes stay per page.
- Data Center is not supported; Forge is Cloud only.

## Earlier version: Apache wiki

Driftcheck started on a public wiki outside Atlassian. Same `core/`, different data; live at https://hk-codegeist2026.fly.dev/apache.

On **2,082 public Apache wiki pages** (every Kafka release plan and KIP, every Flink FLIP on cwiki.apache.org), 710 pages make 1,727 checkable statements about tickets on issues.apache.org. Driftcheck flags **48 serious contradictions on 48 pages**. Every one was checked against the page and the ticket, one by one, by the builder (an AI agent, Claude) against one written rule, with ambiguous cases counted as wrong: **44 of 48 are right (92%)**; the 4 wrong ones are listed with reasons in [bench/precision-grades.json](bench/precision-grades.json) and on [/evidence](https://hk-codegeist2026.fly.dev/evidence).

How many pages would someone have to open to find those 44 confirmed contradictions? Two naive rules, on the same 710 pages:

| Rule | Pages flagged | Hold a confirmed contradiction | Misses | Names the line |
|---|---|---|---|---|
| Page not edited for 90+ days | 673 | 43 (6%) | 1 | no |
| A ticket on the page changed status after the page was last edited | 147 | 34 (23%) | 10 | no |
| **Driftcheck** | **48** | **44 (92%)** | n/a | yes |

The ground truth here is Driftcheck's own confirmed flags, so this measures how much reading each rule costs to reach the same findings, not recall. Recall is not measured: there is no list of every false line on these pages.

All figures are in [numbers.json](numbers.json), measured on the commit named inside it. Grading was done by the builder (an AI agent) reading each page statement and Jira issue; ambiguous cases count as wrong.

#### Reproduce

```sh
node bench/fetch-apache.mjs data/apache          # public Confluence REST, ~2k pages
node bench/fetch-jira.mjs data/apache            # public Jira REST, the tickets those pages mention
node bench/measure.mjs data/apache 2026-12-03 > data/apache/results.json
node bench/summarize.mjs data/apache/results.json bench/precision-grades.json > numbers.json
```

The benchmark imports the same `core/` modules the Forge app runs. Pages and tickets change over time, so a later fetch gives slightly different counts.

Apache limits:
- Sometimes the page is right and the flag is not. Of the 4 wrong Apache flags: 1 page keeps a template's ticket and release, 1 new proposal links an old closed ticket as background, 1 ticket's status in Jira is out of date, and 1 is a backport where page and Jira each name a different correct release. Driftcheck shows both sides and only rewrites when a person clicks.
- Shown but not counted as serious: an open umbrella ticket (it has sub-tasks or "umbrella" in its title) that the page calls done or that shipped parts in the page's release, a page saying "merged" about a ticket left open (often open for other branches), a release the Jira project doesn't have (usually renamed, e.g. Kafka 0.8.3 became 0.9.0.0), a rejected proposal whose ticket was done another way, a ticket closed as “Later”, owner and due-date mismatches, releases implied only by a page title.
- Apache: recall is not measured; the precision grades were done by the builder (an AI agent), one written rule, ambiguous counts as wrong.

## Development

```sh
npm install
node --test test/*.test.mjs
forge deploy -e development && forge install
```

## Licence

MIT. See [LICENSE](LICENSE).
