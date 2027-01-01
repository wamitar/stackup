// Runs the joint inspection over a folder of cloned public repositories and writes
// data/survey.json with totals only. It names no project.
//   node tools/survey.mjs <folder of clones> [--list]
import fs from "node:fs";
import { readNetworks } from "./networks.mjs";
const { rows, skipped } = readNetworks(process.argv[2]), list = process.argv.includes("--list");
const js = rows.flatMap(({ report }) => report.joints), inner = js.filter((j) => j.kind === "agent"), peer = js.filter((j) => j.kind === "peer");
const tally = (a) => Object.fromEntries(["held", "labelled", "loose", "paper", "open"].map((v) => [v, a.filter((j) => j.verdict === v).length]));
const own = (r) => r.report.joints.filter((j) => j.kind === "agent"), multi = rows.filter((r) => own(r).length), count = (a) => new Set(a.map((r) => r.repo)).size;
const out = { read_on: "2027-01-01", repositories: count(rows), networks: rows.length, single_agent: rows.length - multi.length, multi_agent: multi.length,
  agent_joints: { total: inner.length, ...tally(inner), ungrounded: inner.filter((j) => !j.grounded).length }, peer_joints: { total: peer.length, ...tally(peer) },
  // Handovers in one repository are not independent, so the same question is also asked per repository.
  multi_agent_repositories: { total: count(multi), could_check_at_least_one: count(multi.filter((r) => own(r).some((j) => j.verdict === "loose"))), check_at_least_one: count(multi.filter((r) => own(r).some((j) => j.verdict === "held"))) },
  skipped };
console.log(JSON.stringify(out, null, 1));
if (list) for (const r of multi) for (const j of own(r).filter((x) => x.told)) console.log(j.verdict, "|", r.repo, "|", j.told.quote.slice(0, 230));
else fs.writeFileSync("data/survey.json", JSON.stringify(out, null, 2) + "\n");
