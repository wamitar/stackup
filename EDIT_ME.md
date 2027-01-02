# Where to change things

Start it with `node tools/serve.mjs`, open http://127.0.0.1:8080, edit a file, reload. There is no build step for the page.

| To change | Edit |
| --- | --- |
| Any wording on the page | `index.html` |
| Colours and fonts | the `:root` block at the top of `styles.css` |
| The example networks and their wrong figures | `js/specimens.js` (copy one to add your own) |
| What counts as a check, and the sentence a redline adds | `js/stackup.js`: the word lists at the top, and `redlineRule` |
| The recorded test answers | `data/results.json`, played back by `js/replay.js` |
| What the guard says to an agent | `guardNote` and `compareNote` in `js/stackup-guard.js` |
| The 3D assembly: colours, metal, pipes | `LOOK` at the top of `js/stage.js` |
| Where parts sit, and the flat drawing for browsers without WebGL | `js/drawing.js` |
| How many tests a proof run makes | `RUNS` in `js/prooftest.js` |
| What the assistant says and does | `stackup_inspection_desk.hocon`, then rebuild |

After changing the `.hocon` or `agent-manifest.json`, clone https://github.com/cognizant-ai-labs/agentic-web next to this folder and run:

```
node ../agentic-web/skills/agentify-website/scripts/build_network.mjs stackup_inspection_desk.hocon --manifest agent-manifest.json
```

If you change a joint's verdict rules, rerun the tests, `tools/survey.mjs` and `tools/validate.mjs`, then update the numbers in the findings section of `index.html` (the dots read theirs from `data-total` and `data-could`), or they will no longer match the tool.

## Leave alone

- `runtime/` and the files the build writes: the `.network.json`, `agent-mcp.json`, `.well-known/`, `bridge/action-bridge.html`, `bridge/agent-manifest.json`.
- `_headers`: other sites cannot read the agent files without it, and the entry would fail the first judging stage.

## Most worth your own input

1. A joint from your own work in place of the lifting bracket, such as the drivetrain. Judges ask about what you know.
2. The line in the footer that says "I study mechanical engineering", in your words. It speaks as you.
3. A test on another model. Open "Test it on your own model" and press Compare all versions.
