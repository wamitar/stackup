// Tests the reader itself: plants sentences that are, or are not, real checks in public
// networks and counts how often Stackup sorts them correctly.
//   node tools/validate.mjs <folder of clones> [--set tune|test] [--write]
import fs from "node:fs";
import { inspect } from "../js/stackup.js";
import { readNetworks } from "./networks.mjs";
const set = process.argv.includes("tune") ? "tune" : "test", words = JSON.parse(fs.readFileSync(new URL("./wordings.json", import.meta.url)))[set];
const spots = [];
for (const { network, front, report } of readNetworks(process.argv[2]).rows)
  for (const j of report.joints) if (j.verdict === "loose") spots.push({ network, front, j });
/** Share of handovers where one sentence, added to the agent that could check, is read as a check. */
const rate = (sentence) => spots.filter(({ network, front, j }) => {
  const net = structuredClone(network), a = net.tools.find((t) => t.name === j.checker);
  a.instructions += `\n${sentence.replaceAll("CHILD", j.childLabel).replaceAll("TOOL", j.shared[0])}`;
  return inspect(net, front).joints.find((x) => x.id === j.id).verdict === "held";
}).length;
const run = (list) => list.map((sentence) => ({ sentence, read_as_check: rate(sentence) }));
const checks = run(words.checks), decoys = run(words.decoys), n = spots.length, sum = (a) => a.reduce((s, x) => s + x.read_as_check, 0);
const out = { set, handovers: n, checks: { wordings: checks.length, planted: checks.length * n, found: sum(checks), each: checks }, decoys: { wordings: decoys.length, planted: decoys.length * n, mistaken: sum(decoys), each: decoys } };
console.log(`${set}: ${n} handovers. Checks found ${out.checks.found} of ${out.checks.planted}. Decoys mistaken for checks ${out.decoys.mistaken} of ${out.decoys.planted}.`);
for (const x of [...checks, ...decoys]) console.log(String(x.read_as_check).padStart(4), x.sentence);
if (process.argv.includes("--write")) fs.writeFileSync("data/validation.json", JSON.stringify(out, null, 2) + "\n");
