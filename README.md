# Stackup

Tolerance stack-up analysis for agent networks. Stackup shows an open agentic website as an assembly, finds the handovers that would pass on a confident wrong answer, and fits the missing check.

**The problem.** Cognizant AI Lab's HASSUM paper catches agents that are unsure. It reports that an agent which is wrong but consistent sets off neither of its measures. Stackup looks for the places where that error would travel.

## Run it

Needs Node.js 22 or newer.

```
node tools/serve.mjs            # http://127.0.0.1:8080
node --test "tests/*.test.mjs"  # the tests
node tools/stackup.mjs <address or file.json> --fail-on open
```

## How it decides

For each joint, where agent A hands its answer to agent B:

1. Does an agent that the answer must pass have a tool that A, or an agent below A, also used?
2. Do that agent's instructions tell it to check A's answer?

Both: checked. First only: check not used. Second only: empty check. Neither: no check. If the answer says "not checked", the joint gets a warning only.

The proof test hands an agent a known wrong figure and runs the published instructions on a real model, five times, plus one control run. Code looks for the figures in the final answer.

## The survey

`data/survey.json` was made by `tools/survey.mjs` on 1 January 2027 from public GitHub repositories behind the challenge's list of agentic websites. It skips tests, examples, templates, copies and the organisers' own examples. It holds totals only. All 109 sentences that could have been a check were also read one by one. One network sends its answers to a second agent for review, which this method counts as an empty check.

## Limits

Verdicts describe structure, not truth. Checks in site code are invisible to it, unusual wording can be missed, and any shared tool counts as able to re-read.

Independent entry, not endorsed by Cognizant or any partner. See `CREDITS.md` and `EDIT_ME.md`.

## Licence

Stackup's own code is under the [MIT licence](LICENSE). Parts made by others keep theirs: `runtime/`, `bridge/action-bridge.html` and the template behind `site.js` are Apache 2.0, `js/vendor/three.js` is MIT, and the fonts are under the SIL Open Font License. `CREDITS.md` has the details.
