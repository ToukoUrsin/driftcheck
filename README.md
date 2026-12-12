# Driftcheck

A customer writes in: their Jira stopped sending email. The support engineer finds Atlassian’s own article for it, [Jira/Service Management’s notifications are piling up in the mail queue due to the bug JRASERVER-62072](https://support.atlassian.com/jira/kb/jira-service-managements-notifications-are-piling-up-in-the-mail-queue-due-to-the-bug-jraserver-62072/). It is written for “Any Jira version 7.x/8.x”, and its solution still opens with “Since the bug has not been fixed yet, the only way … is to re-start the Jira application”. [JRASERVER-62072](https://jira.atlassian.com/browse/JRASERVER-62072) was resolved on 30 Aug 2023, with the fix in 9.11.0 and later backported to 9.4.18; 61 customers voted for that fix. A customer on 9.12.3 already has that fix, so the article sends them after a bug their release no longer has; a customer on 8.x or 9.4.12 still needs the workaround, but restarting is no longer the only way: 9.4.18 (on the 9.4 line) and 9.11.0 or later fix it.

**Driftcheck** is an Atlassian Forge app for Jira Service Management and Confluence. On a support request it checks every linked KB article against Jira and against the release the customer runs, says what applies to them (still affected, already fixed, no fix coming), writes the correction for the reply, and fixes the article for everyone in one click.

- **Live site:** https://hk-codegeist2026.fly.dev (paste any support.atlassian.com or confluence.atlassian.com article and, if you like, the customer’s release; it is checked against jira.atlassian.com, live, and the reply is written)
- **The 164:** https://hk-codegeist2026.fly.dev/support (every line on support.atlassian.com that lags behind Jira and blind Claude Opus grader agents confirmed, linked to the article and the work item; bare link titles shown apart)
- **The whole flow at normal speed:** https://hk-codegeist2026.fly.dev/walkthrough.mp4 (2:35, two screen recordings on our test site with labelled synthetic customers: the request on Jira 9.4.12, KB articles vs Jira, Send reply, Correct the line, the reply on the request, then the article with its stale sentence struck through and its page history in Confluence; then the Driftcheck agent in Rovo, on the request from the customer on Jira Service Management 5.12.3 (it ships with Jira 9.12.3), asked “Can I send this article to this customer?”)
- **Product docs:** https://hk-codegeist2026.fly.dev/wall (170 statements in confluence.atlassian.com docs, live in 345 places)
- **Install on your Atlassian site (Confluence + Jira):** [installation link](https://developer.atlassian.com/console/install/7b069556-5139-4f53-b3c3-00dc82417319?signature=AYABeFLTV8a5dMkrTF9R3EthBkIAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBJb5DD98aWQqDHTdvV1P8owAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDGhIgcEDIS2msU%2Fd5AIBEIA7iwk7etvFR5WcNHZc0AaTkdGRqdbPWpScmb1eOgBKpiGMuEXMwIW%2FeXyQeRFAda16P81%2BwTsJ6xdCZVsAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgHZZKHu2nNaFHVVj4uGdCpGAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMizXsKcwApfj76ldsAgEQgDsE1vHRha9Kv0FG8mFmLrZr86ALhGAF2z%2BMF%2FTS6ua4KSwE6P%2F7J%2FMqY2sL4cZ7fO%2FTZPNx00GK6eul6gAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEARcteSag8Z9BtkTVXh0CShkAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAxM9CaWgZ2sficS%2FaoCARCAO2EknXH65eBM2KzBVLmv%2FvS3VrSWjV8kWnTMUOwX%2Ff8F2Ogo7GzfTBOQ1tREIux7cwHW%2BV6Wh8CZcgMnAgAAAAAMAAAQAAAAAAAAAAAAAAAAAAOLqFSUtJDhNRNGcfiWR7f%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADJsHlbeMd4fdkyhr1gPHMdkPSNtJaqk7k%2BziXMgj90l6jvTywo7YHFHYHhOK%2FPnijIe8qeTxEJTvQY9ciZgvFGQKO8%3D&product=confluence&product=jira)
- **Numbers:** [numbers.json](numbers.json) (key `kb`; the top level is the [earlier Apache benchmark](#earlier-version-apache-wiki)) · held-out sets: [A](bench/heldout-kb) · [B](bench/heldout-kb-b) · [C](bench/heldout-kb-c) · [D](bench/heldout-kb-d) · support scan: [bench/corpus-support](bench/corpus-support)

## On a support request (Jira Service Management)

- **KB articles vs Jira** (a `jira:issueContext` panel on every request): reads the KB articles the request and its comments link, checks each line that cites a work item against jira.atlassian.com or your own Jira, and reads the customer’s release from the request (“We run Jira Data Center 9.4.12”). For each stale line it says **Still affected** (and which release fixes it), **Already fixed** (the workaround won’t help) or **No fix coming**. A customer who names a Jira Service Management release is matched to the Jira release it ships with (JSM 5.12 ships with Jira 9.12), and the other way round, so a JRASERVER or JSDSERVER fix version reads right for either.
- **The reply is written:** a correction for this requester, editable, sent with **Send reply** (a public comment) or **Add as internal note**.
- **Fix the article for everyone:** **Correct the line** (a short stale line is rewritten to match Jira; a longer one is struck through, with a dated note right under it saying what Jira says) or **Add a dated note**, saved as a Confluence page version that says why. One note per work item, even when two lines cite it.
- **Comment trigger:** when a comment links a stale article (a customer's message, an internal note, or a reply already sent), Driftcheck adds an internal note with the correction to send. Forge has no hook before a public reply goes out, so the check before the answer is the panel ([screenshot](web/public/shots/jsm-note.webp): in our latest run on our test site the note arrived 6 seconds after the comment).
- **Rovo:** the action `check-request-articles` lets the Driftcheck Rovo agent answer “can I send this article to this customer?”. Its four actions only read; nothing changes without a human click. The same actions are declared as MCP tools (see the table below).
- **Internal IT desks:** a known-error page, laid out like Atlassian’s [ITSM known errors template](https://www.atlassian.com/software/confluence/templates/itsm-known-errors) (the problem ticket, its status, the workaround to use while the error is active, the solutions in progress), says “Until ITS-1 is resolved, …” and “A permanent fix is in progress under ITS-1”. The team resolves the problem record and nobody edits the page. When an agent links that page on an incident, the panel shows both lines against the problem record, **Resolved: check the rollout** (there is no release to compare, so it asks the agent to check that the fix reached this user), and the page banner shows “Known error” on the page vs Completed in Jira ([screenshot](web/public/shots/it-known-error.webp), [the page](web/public/shots/it-known-error-page.webp)). **IT known-error demo** on the app’s home page makes a labelled synthetic problem, page and incident. We have no real company’s internal known-error pages to measure on, so this case has no number.
- **Try it:** on the app’s home page, **Create support demo** copies a real Atlassian article into a test space and raises two labelled synthetic requests (customers on Jira 9.4.12 and on Jira Service Management 5.12.3, which ships with Jira 9.12.3) that link it.

## The support.atlassian.com number

On 10 Dec 2026 Driftcheck read **the 1,907 articles on support.atlassian.com that cite a work item** on jira.atlassian.com: 3,068 sentences that cite or point back at a key. It flagged 242 lines. Fresh Claude Opus agents graded every flag blind (sentence, article and ticket in front of them, rule written before): **211 confirmed stale, on 191 articles**; 30 not stale, 1 unsure (on 11 Dec a rule was added and applied to this scan: the "Known problems" list in an upgrade guide to one release is that release's history, so 5 such flags on two upgrade guides are no longer made). 47 of the 211 are bare "KEY - summary" link titles that make no claim of their own, so the headline counts the other **164 lines, on 154 articles**: 120 call a fixed bug open, 40 point to work Atlassian closed with no fix, 4 name the wrong fix version. With the link titles: 154 / 53 / 4. The oldest still calls FE-195 a known issue; Fisheye fixed it in 1.4.3, in February 2008.

**Who it costs.** The 136 fixed bugs those articles still call open carry **14,848 votes and 9,838 watchers** on jira.atlassian.com, and 278 comments posted after Jira marked them fixed (on 79 of them). On JRASERVER-62072, the bug in Atlassian’s mail-queue article ([support.atlassian.com](https://support.atlassian.com/jira/kb/jira-service-managements-notifications-are-piling-up-in-the-mail-queue-due-to-the-bug-jraserver-62072/)), admins wrote: "We have to reset the service every couple of weeks to get the emails flowing again" ([Nov 2022](https://jira.atlassian.com/browse/JRASERVER-62072?focusedCommentId=3205928)), "restarting node is our daily routine for now :)" ([Sep 2023](https://jira.atlassian.com/browse/JRASERVER-62072?focusedCommentId=3341522)) and "the latest 9.4.12 did not include this fix right?" ([Nov 2023](https://jira.atlassian.com/browse/JRASERVER-62072?focusedCommentId=3378444)). That last question, which release has the fix, is what Driftcheck answers per customer. The article shows “Updated on September 26, 2025” and still says to restart. (Counts: bench/stakes.mjs, in numbers.json.)

How often is it right? Set D: 338 sentences drawn at random from support.atlassian.com articles Driftcheck had never been tuned on, labelled STALE / OK / UNSURE by fresh Claude Opus 5.5 agents under a rule committed to git before Driftcheck or the baseline ran (labels: commit [ce65fda](https://github.com/ToukoUrsin/driftcheck/commit/ce65fda); the blind run came after, in [193a99f](https://github.com/ToukoUrsin/driftcheck/commit/193a99f)). If labels from the same model family as the baseline lean anywhere, they lean toward the baseline, not Driftcheck.

| Set D (blind) | Precision | Recall | Cost |
|---|---|---|---|
| **Driftcheck** | **33 of 35 (94%)** | 33 of 63 (52%) | free, deterministic, no model |
| One Claude Opus 5.5 call per sentence | 57 of 75 (76%) | 57 of 63 (90%) | one model call per sentence |
| Both agree | 147 of 151 (97%) across A–D | | one call per flag |

Driftcheck misses more than a model does (it reads only sentences that say a bug is open, tracked, pending or known), and when it flags something it is rarely wrong. That is what a support agent needs before telling a customer “your article is out of date”. All figures, with 95% bootstrap intervals, the blind and current-commit runs and the earlier sets, are in [numbers.json](numbers.json) under `kb`, measured on the commit named there.

## The Atlassian product docs number

Driftcheck also read **3,536 doc and KB articles** on confluence.atlassian.com and checked the **5,060 sentences** that cite a work item. **345 stale lines, on 333 articles, were still live** on 2026-12-06: **170 distinct statements** about 161 work items, many copied into every version of a product’s docs. Customers have cast 7,694 votes on those 161 work items ([votes.json](bench/corpus-kb/votes.json)). Earlier held-out set C (blind, frozen): Driftcheck 27 of 31 (87%), one Opus call per sentence 44 of 65 (68%).

```sh
node bench/fetch-atlassian.mjs data/atlassian && node bench/numbers-kb.mjs data/atlassian > kb-numbers.json
```

## What it does with a KB article

- **Banner:** “This article calls a bug open. Jira says it was fixed.” with the fix version and who still needs the workaround (“Readers on Jira 11.2 have the fix.”).
- **Correct the line, or add a note:** on a KB line that calls a fixed bug open (or still tracks a bug closed without a fix), **Correct the line** swaps that sentence for what Jira says, e.g. “JRASERVER-45878 (CSV importer doesn't import 'Select List (cascading)' field data correctly) was fixed in 9.1.0.”, followed by a dated “rewritten to match Jira” marker ([screenshot of a rewritten line](web/public/shots/kb-rewritten.webp) on our test site). When the sentence says more than the bug state (a lead-in to a list, a long explanation), it strikes the sentence through and adds a dated note under it instead. **Add a note instead** always keeps the wording. Each fix saves a page version saying why; nothing else on the page changes.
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
| Jira Service Management request (`jira:issueContext`) | “KB articles vs Jira”: every linked KB article checked against Jira and the customer’s release (Still affected / Already fixed / No fix coming), the correction written, **Send reply** or **Add as internal note**, and **Correct the line** / **Add a dated note** on the article. |
| Comment trigger (`avi:jira:commented:issue`) | When a comment links a KB article Jira contradicts, an internal note says so. |
| Jira work item panel (`jira:issuePanel`) | “Docs vs Jira”: pages that now say something false about this work item, with the same one-click fix. |
| Rovo agent + skill (`rovo:agent`, `rovo:skill`) | Ask “is this page still true?”, “which pages contradict PAY-12?”, “scan space ENG”. |
| MCP (`rovo:mcp`) | The four actions (`check-request-articles`, `check-confluence-page`, `find-pages-contradicting-work-item`, `scan-space-for-drift`) as MCP tools, for outside AI clients once a site admin turns on external MCP access for the app (a Forge preview feature). |

### Install

1. Open the [installation link](https://developer.atlassian.com/console/install/7b069556-5139-4f53-b3c3-00dc82417319?signature=AYABeFLTV8a5dMkrTF9R3EthBkIAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBJb5DD98aWQqDHTdvV1P8owAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDGhIgcEDIS2msU%2Fd5AIBEIA7iwk7etvFR5WcNHZc0AaTkdGRqdbPWpScmb1eOgBKpiGMuEXMwIW%2FeXyQeRFAda16P81%2BwTsJ6xdCZVsAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgHZZKHu2nNaFHVVj4uGdCpGAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMizXsKcwApfj76ldsAgEQgDsE1vHRha9Kv0FG8mFmLrZr86ALhGAF2z%2BMF%2FTS6ua4KSwE6P%2F7J%2FMqY2sL4cZ7fO%2FTZPNx00GK6eul6gAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEARcteSag8Z9BtkTVXh0CShkAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAxM9CaWgZ2sficS%2FaoCARCAO2EknXH65eBM2KzBVLmv%2FvS3VrSWjV8kWnTMUOwX%2Ff8F2Ogo7GzfTBOQ1tREIux7cwHW%2BV6Wh8CZcgMnAgAAAAAMAAAQAAAAAAAAAAAAAAAAAAOLqFSUtJDhNRNGcfiWR7f%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADJsHlbeMd4fdkyhr1gPHMdkPSNtJaqk7k%2BziXMgj90l6jvTywo7YHFHYHhOK%2FPnijIe8qeTxEJTvQY9ciZgvFGQKO8%3D&product=confluence&product=jira), pick your site, and select **both Confluence and Jira**.
2. Support (needs Jira Service Management): in Confluence, open **Apps › Driftcheck › Try it on a support request › Create support demo**. It copies a real Atlassian KB article into a test space and raises two labelled synthetic requests in a service project you pick, one from a customer on Jira 9.4.12 and one on Jira Service Management 5.12.3 (it ships with Jira 9.12.3). If you are a Jira admin, it raises them on behalf of a labelled synthetic customer account, “Demo customer (synthetic)” (an example.com address, a reserved domain where nobody receives mail); otherwise you are the reporter. Open each request: **KB articles vs Jira** says Still affected on one and Already fixed on the other, with the reply written. **Send reply**, then **Correct the line** to fix the article. For an internal IT desk, pick an IT service project with a Problem work type and click **IT known-error demo**: open the incident it raises.
3. In Confluence, open **Apps › Driftcheck › Try it on real Atlassian KB articles**, pick a space and click **Import articles**. Eight real Atlassian doc and KB articles are copied in, each with its source link.
4. Open one (e.g. “Commonly asked CSV questions and known issues”): the banner shows what Atlassian’s Jira says. **Review and fix › Correct the line**. In Rovo, pick the Driftcheck agent (Rovo lists it once per installed product; both are the same agent) and ask “Can I trust this KB article, or is the bug it describes fixed?”.
5. A whole KB: **Import 40 real articles from the wall** into an empty space, then **Fix a whole space › Check every article › Fix N stale lines › Rewrite**. Check again: every stale line is rewritten or noted.
6. Your own Jira: write a page that says “This is a known bug, tracked in KEY-1” for a work item in one of your projects, resolve the work item with a fix version, then open the page (banner) or the work item (Docs vs Jira panel). We do this with Driftcheck’s own bugs: project DCK and the article “Known issues in Driftcheck” on our test site (DCK-1, fixed in 3.7.0).
7. Optional: **Try it on demo data** creates 7 work items labelled “Driftcheck demo” and a release page that has drifted from them on purpose; open a work item to see the Docs vs Jira panel.

## How it works

1. **Find the claims** (`core/extract.js`). Parses Confluence storage format with source offsets. Claims come from tables with a status / release / owner / due / ticket column, status lozenges, two-column property tables, “Label: value” lines, plain sentences with exactly one ticket key (“PAY-12 shipped in 2.4”), and, weakly, the release in a page title.
2. **Ask Jira** (`src/lib/service.js`). Batch JQL by key, as the signed-in user (`asUser`), so nobody sees a ticket they couldn’t open. Pages that embed a work item are found from Jira’s “mentioned in” remote links plus CQL text search.
3. **Compare by meaning** (`core/compare.js`). Status categories and resolutions, not label strings: Won’t Fix / Won’t Do / Cancelled are “dropped”, Duplicate / Auto Closed are ignored, “partially done”, “accepted”, “approved”, “subsumed” are left alone. Release plans are judged against their own release. Versions are normalised (`v2.4.0` = `2.4`). Severity 3 = done vs not done, dropped, wrong release; 2 = owner, date, title-implied release, a release Jira doesn't have, an open umbrella ticket called done, "merged" vs an open ticket. A title-implied release is not flagged when the row itself names Jira's release ("most of it shipped in 3.6"). On Server/Data Center sites user mentions can't be matched to Jira users, so owner checks there are "can't check".
4. **Fix in place** (`core/fix.js`). Rewrites the status lozenge (with matching colour), version text, user mention or date exactly where it sits, then saves a new page version with the message “Driftcheck: … (matched to Jira)”. It refuses if the page changed since you looked. A KB sentence is rewritten only when it is just the bug-state statement (16 words or fewer besides the bug title, not a list lead-in, tags balanced); otherwise it is struck through (when it sits in one paragraph) and gets a dated note. Release-plan sentences are flagged but never rewritten.

No language model is involved in any decision, and the app stores no page content. Rovo uses the actions: the verdicts come from the same deterministic check, and Rovo's own model words the answer.

```
core/        extractor, comparator, fixer (pure JS, shared by app, benchmark, demo site)
src/         Forge app: resolvers, Rovo actions, UI Kit frontends (byline, banner, home, issue panel)
skills/      Rovo skill
bench/       Apache benchmark: fetch, measure, summarize, grades
web/         public site + live Apache demo (Node, no dependencies), deployed on Fly.io
test/        node --test test/core.test.mjs
```

## Who it's for

Support teams first: the agent on a request sees, before replying, whether the article they are about to send is still true for this customer’s release. That covers vendors’ customer support (an article cites a bug and the release that fixed it) and internal IT desks (a known-error page cites a problem record that has since been resolved). Then KB owners: a KB article that says “this is a known bug, tracked at …” sends customers and agents (human or Rovo) to a workaround long after Jira shipped the fix. Then release managers and anyone reading a status page: the Jira macro shows a ticket's live status, but the words people typed around it (a Status column, "ships in 2.4", "due 12 Dec") don't move. Driftcheck checks those words.

## Real and synthetic data

- **Real:** the Atlassian numbers, the wall and the live check use public articles on confluence.atlassian.com and support.atlassian.com and work items on jira.atlassian.com; the Apache demo uses cwiki.apache.org and issues.apache.org. Nothing is changed there; the site only reads. The Confluence and Rovo screens on the site show real Atlassian articles copied into a test site by the importer. The video has no voice-over; its product footage (between 0:30 and 1:25, cut with 3D scenes) is screen recordings of this version of the app on our test site driftcheck-demo.atlassian.net, recorded from its Forge development environment before release (hence the DEV label), on two demo requests from synthetic customers (SUP-18 on Jira 9.4.12, SUP-19 on Jira Service Management 5.12.3) that link a copied real Atlassian article (zoomed, with the cursor redrawn from the recorded mouse positions and waits shortened); its 3D scenes were rendered in Blender, and its music and sound effects were made in code.
- **Synthetic:** the “Try it on demo data” page and work items are made up and labelled “Driftcheck demo”. The support requests made by **Create support demo** (and shown in the video and on the site) are synthetic customers, labelled “[Driftcheck demo]” and “Demo request made by Driftcheck (synthetic customer)”, and the video’s requests were raised on behalf of a synthetic customer account named “Demo customer (synthetic)”; the KB article they link is a real Atlassian article and JRASERVER-62072 is real. The **IT known-error demo** problem record, known-error page and incident (and their screenshots) are synthetic too, labelled “[Driftcheck demo]” and “Demo page made by Driftcheck (synthetic)”. The Jira “Docs vs Jira” panel screenshot on the site uses Driftcheck’s own real project (DCK) and support article instead.

## Limits

- It checks statements tied to a ticket key. A sentence about work with no key (“checkout ships next week”) is out of scope.
- Free-text statuses are mapped with rules. Unusual status words land in “can’t check” rather than being guessed.
- Sometimes the page is right and the flag is not (for example a backport where page and Jira each name a different correct release). Driftcheck shows both sides and only rewrites when a person clicks.
- Recall on blind set D (support.atlassian.com) is 33 of 63 (52%), on set C (confluence.atlassian.com) 27 of 63 (43%); Driftcheck reads only sentences that say a cited bug is open, tracked, pending or known. Labels are from Claude Opus 5.5 agents, not people.
- The Rovo space scan checks the 20 most recently edited pages per run to stay inside Forge time limits. The app page's **Fix a whole space** checks up to 500 pages, one resolver call per page, driven from the browser. Bulk notes cover KB bug-state lines only; status, release, owner and date fixes stay per page.
- The app runs on Atlassian Cloud (Forge). The customer’s own product, the release a request names, can be any release, Server or Data Center; for a customer on Cloud, Data Center fix releases are not applied to their site.

## Other vendors: CloudBees' knowledge base and MariaDB's docs

Untuned, on CloudBees' public CI knowledge base checked against the public Jenkins Jira (239 articles citing a work item): 14 lines flagged, **4 confirmed stale** by blind grader agents, e.g. "There is an open issue to remove unsafe ciphers: JENKINS-39805", fixed in 2016. The other 10 are the method's weak spot there: Jenkins plugin fixes are not recorded as fix versions in Jira, so Driftcheck can't see that the article already names the fix. Details: [bench/corpus-cloudbees](bench/corpus-cloudbees).

Untuned, on MariaDB's public documentation checked against jira.mariadb.org (377 pages citing a work item, release notes left out): 5 lines flagged, **1 confirmed stale**: "Leaf certificates issued by intermediate CAs are not supported by Galera, see MDEV-35812", fixed in October 2026. Those docs rarely say whether a bug is open (54 of 377 pages do), so there is little to find. Details: [bench/corpus-mariadb](bench/corpus-mariadb).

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
