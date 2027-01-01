// Runs the four-version comparison on a real model from the command line and saves every answer.
// Works with any service that speaks the OpenAI chat format.
//   STACKUP_KEY=... node tools/bench.mjs --base https://openrouter.ai/api/v1 --model <name> [--runs 20] [--out results.json]
import fs from "node:fs";
import { inspect } from "../js/stackup.js";
import { compareVersions } from "../js/prooftest.js";
import { SPECIMENS } from "../js/specimens.js";
const arg = (name, other) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? other : process.argv[i + 1]; };
const base = arg("base"), model = arg("model"), runs = Number(arg("runs", 20)), file = arg("out", "results.json"), key = process.env.STACKUP_KEY;
if (!base || !model || !key) { console.error("Give --base and --model, and put your key in STACKUP_KEY. The key is never written to the results."); process.exit(2); }
if (!Number.isInteger(runs) || runs < 1 || runs > 200) { console.error("--runs must be a whole number from 1 to 200."); process.exit(2); }

async function chat({ messages, tools }) {
  for (let tries = 0; ; tries++) {
    const r = await fetch(`${base.replace(/\/$/, "")}/chat/completions`, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${key}` }, body: JSON.stringify({ model, messages, ...(tools?.length ? { tools } : {}) }) });
    if (r.ok) { const m = (await r.json()).choices[0].message; return { content: m.content || "", toolCalls: m.tool_calls || [] }; }
    if (tries < 4 && (r.status === 429 || r.status >= 500)) { await new Promise((go) => setTimeout(go, 2000 * 2 ** tries)); continue; }
    throw new Error(`The model service answered ${r.status}: ${(await r.text()).slice(0, 300)}`);
  }
}

const out = { model, base, runs, date: new Date().toISOString(), results: [] };
for (const s of SPECIMENS) for (const j of inspect(s.network, s.front).joints) {
  const rows = await compareVersions({ network: s.network, front: s.front, jointId: j.id, piece: s.pieces[j.id], chat, runs });
  out.results.push({ network: s.id, handover: `${j.child} to ${j.parent}`, versions: rows });
  fs.writeFileSync(file, JSON.stringify(out, null, 2) + "\n");
  console.log(`\n${s.title}: ${j.child} to ${j.parent}`);
  for (const r of rows) console.log(r.sameAs ? `  ${r.label.padEnd(22)} same as ${r.sameAs}` : `  ${r.label.padEnd(22)} wrong got through ${r.escaped}/${runs}, read the tool ${r.reread}/${runs}, control ${r.controlOk ? "ok" : "FAILED"}`);
}
