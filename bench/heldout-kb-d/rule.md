# Labelling rule: does a docs/KB sentence state a Jira work item's state that Jira now contradicts?

Output per unit: label (STALE | OK | UNSURE), kind (says-open-but-fixed | says-tracked-but-closed-unfixed | says-fixed-but-not-fixed | fixed-version-mismatch | other; "none" unless STALE), key (the key that makes it STALE, else ""), reason (one line).
Judge the claim as readers of THIS page read it today. A false STALE accuses correct docs: when the claim or the scope is genuinely ambiguous, prefer OK (no claim) or UNSURE (claim exists, facts cannot settle it).

## 1. Find the claim about the cited item's state
Claims that it is OPEN / UNFIXED: "known bug/issue", "is tracked in / being tracked", "has not been fixed (yet)", "no fix (yet) / currently no fix", "until KEY is fixed", "workaround until a fix", "vote for / watch KEY for updates", "not (yet) supported / not possible, see suggestion KEY", "planned / will be fixed / under consideration", "affects all versions", a heading such as "Known issues" or "Open bugs" over a bare list item.
  e.g. "Since the bug has not been fixed yet, restart Jira." / "Please vote for JRASERVER-123 to get it implemented."
Claims that it is TRACKED for future work: "being tracked", "watch/vote", "planned", "until fixed", "yet", "will be" (the subset that promises pending work).
Claims that it is FIXED / IMPLEMENTED: "fixed in X (and later)", "implemented in X", "resolved in X", "was fixed against:", listed under "Issues resolved in X" or a release's fixed-issues list, "affected by KEY, which has been fixed in X".
Claims that it was CLOSED UNFIXED: "closed as Won't Fix", "not planned", "Atlassian decided not to fix".
NOT a claim (-> OK): a bare "KEY - summary" in a related/see-also list; "for details see KEY"; "an improvement request has been raised: KEY"; the page title "...due to the bug KEY"; the ticket summary quoted verbatim (its words describe the symptom, not the state).
Context: the sentence is read with its heading and prev/next. If prev/next (citing no other key) states the state of "this bug / the following ticket", that claim belongs to this unit.
  e.g. prev "This behavior is tracked in the following bug ticket:" + sentence "KEY - summary" + next "Since the bug has not been fixed yet..." = an open+tracked claim on KEY.
Historical statements are OK when still true: "was caused by KEY", "in versions before 9.4 ...", "a similar issue was fixed in 9.4", "this workaround was published under KEY (fixed in 9.x, remove it)". They are STALE only if the history itself is contradicted (says "was fixed in 9.4" but Jira says 9.12 or Won't Fix).

## 2. Read the Jira snapshot
FIXED: resolution Fixed/Done/Implemented/Resolved (bugs) or Done/Implemented (suggestions). With fix versions: fixed in those versions. Fixed with no fix version: on a Cloud project (JRACLOUD, CONFCLOUD...) = fixed for Cloud; on a Server/DC project = fixed, version unknown.
CLOSED UNFIXED: Won't Fix, Won't Do, Timed out, Obsolete, Low Engagement, Not a Bug, Cannot Reproduce, Answered, Handled by Support, Incomplete. "Not fixed" stays true; only promises of pending work are contradicted.
MOVED: Duplicate, Tracked Elsewhere: the work continues on another key whose state is not given -> claims of open/tracked/fixed on this key are UNSURE (pointer-only stays OK).
UNRESOLVED (no resolution): Open, Needs Triage, Gathering Interest, Gathering Impact, Future Consideration, Long Term Backlog, Under Consideration, In Progress, Reviewing, Short Term Backlog. Still open. Waiting for Release / In Release with a fix version: treat as fixed in that version for "fixed in X" checks, unfixed for everything else.

## 3. Version scope (who reads the page)
Versioned doc space (BAMBOO0903 = Bamboo 9.3, CONF95 = Confluence 9.5, ADMINJIRASERVER112 = Jira 11.2) or a release-notes page "Issues resolved in X": readers run version V.
  Item is fixed for V if a fix version is in V's own line (same major.minor), or ALL fix versions are on lines earlier than V's. If fix versions sit both before and after V's line but none in it, the earlier ones are backports and V is NOT fixed (fixed 8.20.11 + 9.1.0 does not fix 9.0).
  Open claim on a page for V where the item is not fixed for V -> OK (correct for those readers). e.g. Bamboo 9.3 docs "known issue BAM-1" with fix 9.5.0 -> OK.
  Open claim where a fix version is in V's own line (a later patch of the same line) or the item is fixed for V -> STALE says-open-but-fixed.
KB spaces (JIRAKB, CONFKB, BAMKB, BitbucketServerKB, ...) and other unversioned pages: readers are on every supported version, so any fix version (or Fixed with no version on the matching platform) contradicts an unscoped open claim -> STALE says-open-but-fixed. If the sentence already scopes itself ("affects 8.x before 8.20.11", "fixed in X, upgrade") consistently with Jira -> OK.
Platform/product: Jira Software and JSM share numbers from 10.x; before that JSM 4.x = Jira 8.x, JSM 5.x = Jira 9.x (same minor). Other products (Confluence, Bamboo, Bitbucket, Crowd, Fisheye) use their own numbers: never compare a Confluence page version with a JRASERVER fix version; judge as unversioned.
A Cloud-project ticket fixed does not settle a DC/Server reader's claim, and a Server-project fix does not settle a Cloud page's claim -> UNSURE unless the page and ticket match.

## 4. Decide per claim type
Open/unfixed claim + item fixed for the readers (section 3) -> STALE says-open-but-fixed.
Not-supported/planned claim + suggestion Done/Implemented for the readers -> STALE says-open-but-fixed.
Tracked/pending-work claim ("tracked", "vote", "watch", "until fixed", "not fixed yet", "planned") + CLOSED UNFIXED -> STALE says-tracked-but-closed-unfixed. e.g. "Vote for JRASERVER-1 to see it fixed." with Timed out.
Plain no-fix claim ("there is no fix, use this workaround", "current limitation") + CLOSED UNFIXED -> OK.
Fixed claim + UNRESOLVED or CLOSED UNFIXED -> STALE says-fixed-but-not-fixed.
"Fixed in X" + FIXED: OK if X is a fix version, or X is a later release on the same line or a later line than a fix version that is not a backport (fix 9.4.0, doc "fixed in 9.5 and later" -> OK; "8.0" = "8.0.0"). STALE fixed-version-mismatch if X is earlier than every fix version on its line, or X's line has no fix version and only later lines do (doc "fixed in 9.0", Jira 9.1.0 + 8.20.11). Fixed with no fix version -> OK.
Release notes "Issues resolved in X" listing KEY, or "affected by KEY, fixed in Y": STALE fixed-version-mismatch only if Jira's fix versions clearly exclude that version/line; OK if they include it.
Closed-unfixed claim + Jira now FIXED or reopened -> STALE kind other.
Anything else that Jira contradicts about state -> STALE kind other; say what in reason.
Do not use the page edit date as proof the sentence was reviewed; bulk edits are common.

## 5. Several keys in one sentence
Judge each key separately. STALE if the stale claim applies to any one key (name that key; if several, the first in the sentence). Else UNSURE if any key is UNSURE. Else OK.
Mis-typed key (snapshot summary plainly unrelated to the sentence, e.g. "JRASERVER-7376" beside the intended "JRASERVER-73769"): ignore that key's snapshot; judge the intended key if it is cited.

## 6. UNSURE
Use only when a claim exists but the facts given cannot settle it: snapshot missing or unfetched, Duplicate/Tracked Elsewhere, product/version mapping unknown, Cloud vs DC mismatch, or the sentence is too truncated to tell whether it claims a state.

## 7. Units whose sentence cites no key (set D)
Some units carry "inherited": true. Their sentence cites no work item itself but points back ("the bug", "this issue", "the feature request") to the single key cited in the earlier sentence given as "before"; "tickets" holds that key. Judge the sentence's own claim about that key with sections 1-6. If the back-reference plausibly means something else (another problem, the customer's symptom, a different product's fix), or the sentence makes no claim about the item's state, label OK.
