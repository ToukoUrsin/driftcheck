# Held-out set B (final measurement)

Set A (../heldout-kb) was used once blind (first run: precision 35/38 = 92%, recall 35/86 = 41%), then its errors were studied to improve the method, so it is no longer held out.
Set B: 600 new sentences drawn the same way (seeded hash) from held-out pages that are in neither the dev set nor set A, with no sentence text repeated from set A, deduplicated, citing at least one resolved ticket.
Labels: fresh blind AI labellers (Claude Opus) using the same rule.md, committed before the method was run on set B.
Pool size: 994 sentences.
