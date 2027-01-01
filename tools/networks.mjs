// Finds every distinct agent network in a folder of cloned public repositories.
import fs from "node:fs"; import path from "node:path"; import crypto from "node:crypto";
import { inspect } from "../js/stackup.js";
const SKIP = /(^|\/)(node_modules|tests?|__tests__|fixtures?|templates?|examples?|dist|build|out|output|vendor|third_party|archive|backup|agentic-web)(\/|$)/i;
const OFFICIAL = /tidewhistle|marrow_point|little_oven/i;

export function readNetworks(root) {
  const files = [];
  (function walk(dir, rel) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.name === ".git" || e.isSymbolicLink()) continue;
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) { if (!SKIP.test(e.name)) walk(path.join(dir, e.name), r); } else if (e.name.endsWith(".network.json")) files.push(r);
    }
  })(root, "");
  const seen = new Set(), names = new Set(), skipped = { official: 0, duplicate: 0, unreadable: 0 }, rows = [];
  for (const f of files.sort()) {
    if (OFFICIAL.test(path.basename(f))) { skipped.official++; continue; }
    let network; try { network = JSON.parse(fs.readFileSync(path.join(root, f), "utf8")); } catch { skipped.unreadable++; continue; }
    const key = crypto.createHash("sha256").update(JSON.stringify(network)).digest("hex"), repo = f.split("/")[0], name = `${repo}/${path.basename(f)}`;
    if (seen.has(key) || names.has(name)) { skipped.duplicate++; continue; }
    let front;
    for (let d = path.dirname(path.join(root, f)); d.startsWith(root) && !front; d = path.dirname(d)) {
      try { const m = JSON.parse(fs.readFileSync(path.join(d, "agent-manifest.json"), "utf8")); front = m.networks?.find((x) => String(x.hocon).endsWith(path.basename(f)))?.front_man; break; } catch { /* keep looking up */ }
    }
    let report; try { report = inspect(network, front); } catch { skipped.unreadable++; continue; }
    seen.add(key); names.add(name); rows.push({ f, repo, network, front, report });
  }
  return { rows, skipped };
}
