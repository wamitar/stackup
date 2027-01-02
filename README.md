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

The comparison runs the same test on four versions of a handover: as published, tool only, instruction only, and both. That shows which part of a check does the work. Rates come with a 95% Wilson interval. From the command line:

```
STACKUP_KEY=... node tools/bench.mjs --base https://openrouter.ai/api/v1 --model <name> --runs 20
```

### Measured

Wrong answers reaching the customer alone, 1 January 2027, five runs per version:

| Test | As published | Tool only | Instruction only | Both |
| --- | --- | --- | --- | --- |
| Delivery date, Claude Haiku | 5 of 5 | 5 of 5 | 5 of 5, with a caution | 0 of 5 |
| Return window, Claude Haiku | 5 of 5 | | | 0 of 5 |
| Delivery date, Claude Sonnet | 5 of 5 | | | 0 of 5 |

With both, all 15 answers gave the right figure and said the sources disagree. Controls passed. These are made-up networks, run in an agent workspace and not in the browser runtime. Three of the 12 Sonnet agents printed their tools' source first, so they saw the prepared replies. `data/results.json` has every answer, and the page plays them back without a key.

## Add the check to a site

**In the instructions.** Download the corrected network from the page, or use `--redline J3 --out new.network.json`.

**In the page's code.** An agent can ignore an instruction: one test agent read "30 days" and still told the shopper 90. The guard holds the answer back until the agent has read the tool.

```js
import { installGuard } from "./js/stackup-guard.js";
const { engine } = await boot("#app");
installGuard(engine);
```

Copy `js/stackup-guard.js` and `js/stackup.js`. The guard adds one model call when an agent skipped its check, and none when it didn't. If the agent still refuses, the answer is shown with "Not checked". Five test agents that had answered wrongly were sent the guard's message, and all five then gave the right figure. The code around that message is tested with a stand-in model, in `tests/` and in the browser runtime. It holds back answers that stream, so text appears at once instead of word by word.

**In your build.**

```yaml
- uses: wamitar/stackup@main
  with:
    target: my_site.network.json   # or an address
    fail-on: open                  # or loose, which is stricter
```

## The survey

`data/survey.json` was made by `tools/survey.mjs` on 1 January 2027 from public GitHub repositories behind the challenge's list of agentic websites. It skips tests, examples, templates, copies and the organisers' own examples. It holds totals only. All 109 sentences that could have been a check were also read one by one.

### Testing the reader

`tools/validate.mjs` plants sentences in the 181 public handovers that could be checked. `tools/wordings.json` holds two sets, both written before either was run. The first found a real weakness: the reader knew 5 of 12 ordinary ways to ask for a check. It was improved on that set only, then run once on the second: 11 of 12 checks found, 2 of 8 decoys mistaken for checks. It was not changed after that. The wordings and the reader have the same author, so treat this as a floor test, not an independent one.

## Limits

Verdicts describe structure, not truth. Checks in site code are invisible to it, unusual wording can be missed, and a shared tool counts as able to re-read unless its name says it changes something, such as `open_` or `book_`.

Independent entry, not endorsed by Cognizant or any partner. See `CREDITS.md` and `EDIT_ME.md`.

## Licence

Stackup's own code is under the [MIT licence](LICENSE). Parts made by others keep theirs: `runtime/`, `bridge/action-bridge.html` and the template behind `site.js` are Apache 2.0, `js/vendor/three.js` is MIT, and the fonts are under the SIL Open Font License. `CREDITS.md` has the details.
