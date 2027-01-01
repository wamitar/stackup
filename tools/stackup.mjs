#!/usr/bin/env node
// Inspect an agent network from the command line or a build.
//   node tools/stackup.mjs <address or file.json> [--front name] [--fail-on open|loose] [--json] [--redline J3 [--out file]]
import fs from "node:fs";
import { inspect, redline, VERDICTS } from "../js/stackup.js";
import { readNetwork } from "../js/reader.js";

const args = process.argv.slice(2), target = args.find((a, i) => !a.startsWith("--") && !["--front", "--fail-on", "--redline", "--out"].includes(args[i - 1]));
const opt = (n) => { const i = args.indexOf(n); return i < 0 ? undefined : args[i + 1]; };
if (!target) { console.error("Usage: node tools/stackup.mjs <address or file.json> [--front name] [--fail-on open|loose] [--json] [--redline J3 [--out file]]"); process.exit(2); }
const failOn = opt("--fail-on");
if (args.includes("--fail-on") && !["open", "loose"].includes(failOn)) { console.error("--fail-on takes open or loose."); process.exit(2); }
try {
  const found = fs.existsSync(target) ? { name: target, network: JSON.parse(fs.readFileSync(target, "utf8")), front: opt("--front") } : await readNetwork(target);
  const report = inspect(found.network, opt("--front") || found.front);
  if (opt("--redline")) {
    const r = redline(found.network, report, opt("--redline")), text = JSON.stringify(r.network, null, 2) + "\n";
    if (opt("--out")) { fs.writeFileSync(opt("--out"), text); console.log(`Wrote ${opt("--out")}. ${r.agent} gained ${r.added.join(", ") || "no tools"} and this instruction:\n${r.rule}`); } else process.stdout.write(text);
  } else if (args.includes("--json")) console.log(JSON.stringify({ network: found.name, ...report.summary, joints: report.joints }, null, 2));
  else {
    console.log(`${found.name}: ${report.summary.agents} agents, ${report.summary.joints} joints`);
    for (const j of report.joints) console.log(`  ${j.id.padEnd(4)} ${VERDICTS[j.verdict].label.padEnd(12)} ${j.childLabel} -> ${j.parent}. ${VERDICTS[j.verdict].short}.`);
    for (const n of report.notes) console.log(`  Note: ${n}`);
  }
  const bad = report.joints.filter((j) => j.verdict === "open" || j.verdict === "paper" || (failOn === "loose" && j.verdict === "loose"));
  if (failOn && bad.length && !opt("--redline")) { console.error(`Failed: ${bad.map((j) => j.id).join(", ")} would pass on a wrong answer.`); process.exitCode = 1; }
} catch (e) { console.error(e.message); process.exitCode = 2; }
