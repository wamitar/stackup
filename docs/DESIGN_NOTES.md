# Design notes

Written on 1 January 2027, after the first versions were built, to record why Stackup is the way it is.

## The problem

Cognizant AI Lab's HASSUM paper (arXiv 2608.14707) samples an agent's answer several times and steps in when the samples disagree. Its failure analysis says a single false fact gives steady, matching samples, so neither measure fires. That is the gap Stackup works on.

## Why not something else

- **Run uncertainty sampling in the browser.** It would repeat the paper, and it has the same blind spot.
- **Only inject faults and report a score.** MAS-FIRE and similar papers already do this in a lab. It says a network is weak, not which handover to fix.
- **Check that a site asks before it acts.** Other entries on the challenge list already cover consent, prompt injection and conformance.

Tolerance stack-up gave a different question: if this part is wrong, would anything further along notice?

## What changed along the way

- **The check detector was wrong at first.** It counted 10 handovers as checked. Reading them showed sentences like "You help consumers verify…", which describe a job, not a check. The rule now needs the sentence to be about the other agent's answer. The count went to 0 of 363.
- **109 possible check sentences were read one by one** to look for checks the rule misses.
- **The detector then failed its own test.** Planted checks in ordinary wordings showed it recognised 5 of 12. It was rebuilt on that set, then scored once on a second set: 11 of 12 found, 2 of 8 decoys mistaken. The survey still gave 0 of 363.
- **Tools that only change something no longer count** as a way to re-read. That moved 5 handovers, from 186 that could be checked to 181.
- **The test bench had a bug.** It gave readings to an agent that did not have the tool, which would have made the instruction alone look better than it is.
- **A tool or an instruction alone did nothing.** Both halves were wrong 5 of 5 times on Claude Haiku. Together, 0 of 5.
- **One agent read the right policy and ignored it.** It read 30 days and told the shopper 90. That is why the guard exists: it checks in code that the agent looked, and asks again if the answer still uses the other figure.
- **The page was explaining too much.** The results moved above the method, and the test form folds away.
- **The first look was a flat engineering drawing.** It was dropped for the 3D assembly.
- **A looping network of 300 agents could freeze the page.** Networks over 60 agents or 600 links are now refused.

## Not built yet

- Tests on models other than Claude Haiku and Claude Sonnet, and the guard with a real model inside the browser runtime.
- Reading checks that live in a site's code.
- Testing whether the added instruction costs accuracy when the first answer was right.
