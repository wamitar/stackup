# Credits

| What | Commit | Licence | Used for |
| --- | --- | --- | --- |
| [cognizant-ai-labs/agentic-web](https://github.com/cognizant-ai-labs/agentic-web) | e6dff3d | Apache 2.0 | `runtime/` unchanged, and templates behind `site.js`, the assistant styles and `bridge/` |
| [anthropics/skills](https://github.com/anthropics/skills), frontend-design | 719bc4d | See its LICENSE.txt | Design guidance: take the look from the subject, avoid stock layouts |
| [pbakaus/impeccable](https://github.com/pbakaus/impeccable) | b6ac55d | Apache 2.0 | Design guidance: contrast, spacing, states, things to refuse |
| [Leonxlnx/taste-skill](https://github.com/Leonxlnx/taste-skill) | 033b4aa | MIT | Design guidance: working example first, plain words |
| [vercel-labs/agent-skills](https://github.com/vercel-labs/agent-skills), web-design-guidelines | 18e8440 | See repository | Accessibility and interaction checklist |
| [three.js](https://github.com/mrdoob/three.js), npm package, bundled in `js/vendor/three.js` | 0.188.0 | MIT | The 3D assembly |
| Archivo, through Fontsource | npm package | SIL OFL 1.1 | Headings and large figures |
| Instrument Sans, through Fontsource | 6.0.1 | SIL OFL 1.1 | Body text |
| [Krirox/anti-ai-slop-skills](https://github.com/Krirox/anti-ai-slop-skills) | 666bdd6 | See repository | Design review checklist |

No code or text from the design skills is in this project. Their scripts were not run.

Research: Knowlton, Guha and Miikkulainen, [Semantic Uncertainty-Guided Orchestration in Hierarchical Multi-Agent Systems](https://arxiv.org/abs/2608.14707), 2026.
Related work on putting faults into agent systems: [MAS-FIRE](https://arxiv.org/abs/2602.19843) and [From Spark to Fire](https://arxiv.org/abs/2603.04474), 2026. They study frameworks in a lab. Stackup inspects published agentic websites in the browser, reads the weak joints from the files alone, and writes the fix.
