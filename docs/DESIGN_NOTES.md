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
- **109 possible check sentences were read by hand** to look for checks the rule misses.
- **The first look was a flat engineering drawing.** It was dropped for the 3D assembly.
- **A looping network of 300 agents could freeze the page.** Networks over 60 agents or 600 links are now refused.

## Not built yet

- Live test results on real models, before and after a check is fitted.
- Reading checks that live in a site's code.
- Telling tools that read from tools that only write. Today any shared tool counts.
- Testing whether the added instruction costs accuracy when the first answer was right.
