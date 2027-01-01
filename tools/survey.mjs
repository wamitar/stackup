// Runs the joint inspection over a folder of cloned public repositories and writes
// data/survey.json with totals only. It names no project.
//   node tools/survey.mjs <folder of clones> [--list]
import fs from "node:fs"; import path from "node:path"; import crypto from "node:crypto";
import { inspect } from "../js/stackup.js";
const root = process.argv[2], list = process.argv.includes("--list");
const SKIP = /(^|\/)(node_modules|tests?|__tests__|fixtures?|templates?|examples?|dist|build|out|output|vendor|third_party|archive|backup|agentic-web)(\/|$)/i;
const OFFICIAL = /tidewhistle|marrow_point|little_oven/i;
const files = [];
(function walk(dir, rel) { for (const e of fs.readdirSync(dir, { withFileTypes: true })) { if (e.name === ".git" || e.isSymbolicLink()) continue; const r = rel ? rel + "/" + e.name : e.name; if (e.isDirectory()) { if (!SKIP.test(e.name)) walk(path.join(dir, e.name), r); } else if (e.name.endsWith(".network.json")) files.push(r); } })(root, "");
const seen = new Set(), names = new Set(), repos = new Set(), skipped = { official: 0, duplicate: 0, unreadable: 0 }, rows = [];
for (const f of files.sort()) {
  if (OFFICIAL.test(path.basename(f))) { skipped.official++; continue; }
  let n; const text = fs.readFileSync(path.join(root, f), "utf8");
  try { n = JSON.parse(text); } catch { skipped.unreadable++; continue; }
  const key = crypto.createHash("sha256").update(JSON.stringify(n)).digest("hex"), name = f.split("/")[0] + "/" + path.basename(f);
  if (seen.has(key) || names.has(name)) { skipped.duplicate++; continue; }
  let front; for (let d = path.dirname(path.join(root, f)); d.startsWith(root) && !front; d = path.dirname(d)) { try { const m = JSON.parse(fs.readFileSync(path.join(d, "agent-manifest.json"), "utf8")); front = m.networks?.find((x) => String(x.hocon).endsWith(path.basename(f)))?.front_man; break; } catch { /* keep looking up */ } }
  let r; try { r = inspect(n, front); } catch { skipped.unreadable++; continue; }
  seen.add(key); names.add(name); repos.add(f.split("/")[0]); rows.push({ f, r });
}
const js = rows.flatMap(({ r }) => r.joints), inner = js.filter((j) => j.kind === "agent"), peer = js.filter((j) => j.kind === "peer");
const tally = (a) => Object.fromEntries(["held", "labelled", "loose", "paper", "open"].map((v) => [v, a.filter((j) => j.verdict === v).length]));
const multi = rows.filter(({ r }) => r.joints.some((j) => j.kind === "agent"));
const out = { read_on: "2027-01-01", repositories: repos.size, networks: rows.length, single_agent: rows.length - multi.length, multi_agent: multi.length,
  agent_joints: { total: inner.length, ...tally(inner), ungrounded: inner.filter((j) => !j.grounded).length }, peer_joints: { total: peer.length, ...tally(peer) },
  networks_all_held: multi.filter(({ r }) => r.joints.filter((j) => j.kind === "agent").every((j) => j.verdict === "held")).length,
  networks_none_held: multi.filter(({ r }) => r.joints.filter((j) => j.kind === "agent").every((j) => j.verdict !== "held")).length, skipped };
console.log(JSON.stringify(out, null, 1));
if (list) for (const { f, r } of multi) for (const j of r.joints.filter((x) => x.told)) console.log(j.verdict, "|", f.split("/")[0], "|", j.told.quote.slice(0, 230));
else { fs.mkdirSync("data", { recursive: true }); fs.writeFileSync("data/survey.json", JSON.stringify(out, null, 2) + "\n"); }
