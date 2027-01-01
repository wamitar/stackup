// Draws a network as an exploded assembly. Agents are parts, joints are where they mate.
// A solid shaft means the joint is checked. A hollow shaft could be. A broken one cannot.
import { VERDICTS } from "./stackup.js";

const NS = "http://www.w3.org/2000/svg";
const el = (name, attrs = {}, ...kids) => {
  const n = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) if (v !== undefined && v !== null) n.setAttribute(k, v);
  n.append(...kids);
  return n;
};
const clip = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const MAX_TOOLS = 3;

/** Work out where each part sits. u runs along the assembly, v across it. */
export function layout(report, tall) {
  const parts = new Map();
  const longest = Math.max(...report.agents.map((a) => a.name.length), 12);
  const wide = tall ? 166 : Math.min(290, Math.max(196, longest * 8.4 + 44));
  const add = (id, name, tools, depth, peer) => {
    const lines = tools.slice(0, MAX_TOOLS).map((t) => t.label);
    if (tools.length > MAX_TOOLS) lines.push(`and ${tools.length - MAX_TOOLS} more`);
    const high = (tall ? 58 : 46) + lines.length * 19 + (lines.length ? 6 : 0);
    parts.set(id, { id, name, lines, depth, peer, w: wide, h: high, kids: [] });
  };
  for (const a of report.agents) add(a.name, a.name, a.instruments, a.depth, false);
  const keyOf = (j) => (j.kind === "peer" ? `peer:${j.id}` : j.child);
  for (const j of report.joints) {
    if (j.kind === "peer") add(keyOf(j), j.childLabel, [], report.agents.find((a) => a.name === j.parent).depth + 1, true);
  }
  for (const j of report.joints) parts.get(j.parent).kids.push({ joint: j, part: parts.get(keyOf(j)) });
  for (const p of parts.values()) if (!tall) p.h = Math.max(p.h, p.kids.length * 34 + 12);

  // Across the assembly: leaves take a row each, a parent sits level with its children.
  const along = (p) => (tall ? p.h : p.w), across = (p) => (tall ? p.w : p.h);
  const space = tall ? 14 : 46;
  const owner = new Map();
  const claim = (p) => { for (const k of p.kids) if (!owner.has(k.part) && k.part !== parts.get(report.front) && k.part.depth === p.depth + 1) { owner.set(k.part, p); claim(k.part); } };
  claim(parts.get(report.front));
  const own = (p) => [...new Set(p.kids.map((k) => k.part))].filter((k) => owner.get(k) === p);
  const need = (p) => { const k = own(p); return Math.max(across(p), k.reduce((sum, q) => sum + need(q), 0) + space * Math.max(0, k.length - 1)); };
  const place = (p, start) => {
    const size = need(p), kids = own(p);
    p.v = start + size / 2;
    let at = start + (size - (kids.reduce((sum, q) => sum + need(q), 0) + space * Math.max(0, kids.length - 1))) / 2;
    for (const k of kids) { place(k, at); at += need(k) + space; }
  };
  place(parts.get(report.front), 0);

  const deepest = Math.max(...[...parts.values()].map((p) => p.depth));
  const fan = Math.max(0, ...[...parts.values()].map((p) => Math.ceil(p.kids.length / 2) - 1));
  const gap = tall ? 84 + fan * 9 : 186 + fan * 13;
  const column = [];
  for (let d = deepest, u = 0; d >= 0; d--) {
    const size = Math.max(...[...parts.values()].filter((p) => p.depth === d).map(along), 0);
    column[d] = { u, size };
    u += size + gap;
  }
  const at = (u, v) => (tall ? [v, u] : [u, v]);
  for (const p of parts.values()) {
    const c = column[p.depth];
    p.u0 = c.u + (c.size - along(p)); p.u1 = p.u0 + along(p);
    p.v0 = p.v - across(p) / 2; p.v1 = p.v + across(p) / 2;
    p.kids.sort((a, b) => a.part.v - b.part.v || (a.part.u0 ?? 0) - (b.part.u0 ?? 0));
    p.kids.forEach((k, i) => { k.v = p.v0 + ((i + 1) * across(p)) / (p.kids.length + 1); });
  }
  const length = column[0].u + column[0].size;
  return { parts, at, tall, gap, length, breadth: need(parts.get(report.front)), front: parts.get(report.front) };
}

/** A part's outline: chamfered corners, a socket for each child, a spigot for its parent. */
function outline(p, at) {
  const C = 7, S = 9, D = 13, pts = [];
  const go = (u, v) => pts.push(at(u, v));
  go(p.u0 + C, p.v0); go(p.u1 - C, p.v0); go(p.u1, p.v0 + C);
  go(p.u1, p.v - S); go(p.u1 + D, p.v - S); go(p.u1 + D, p.v + S); go(p.u1, p.v + S);
  go(p.u1, p.v1 - C); go(p.u1 - C, p.v1); go(p.u0 + C, p.v1); go(p.u0, p.v1 - C);
  for (const k of [...p.kids].reverse()) { go(p.u0, k.v + S); go(p.u0 + D, k.v + S); go(p.u0 + D, k.v - S); go(p.u0, k.v - S); }
  go(p.u0, p.v0 + C);
  return `M${pts.map((q) => q.map((n) => n.toFixed(1)).join(" ")).join("L")}Z`;
}

/** The line a joint follows, from the child's spigot into the parent's socket. */
function run(from, k, parent, at, tall) {
  const u0 = from.u1 + 13, u1 = parent.u0 + 13, straight = Math.abs(from.v - k.v) < 1;
  // Inner joints turn first, so lines into the same part do not cross.
  const i = parent.kids.indexOf(k), turn = Math.min(i, parent.kids.length - 1 - i);
  const bend = Math.max(u0 + 6, parent.u0 - (tall ? 12 + turn * 9 : 20 + turn * 13));
  const pts = straight ? [at(u0, from.v), at(u1, k.v)] : [at(u0, from.v), at(bend, from.v), at(bend, k.v), at(u1, k.v)];
  return { d: `M${pts.map((q) => q.map((n) => n.toFixed(1)).join(" ")).join("L")}`, tag: at(u0 + (tall ? 25 : 82), from.v) };
}

export class Drawing {
  /** @param {HTMLElement} host  @param {(jointId: string) => void} onPick */
  constructor(host, onPick) {
    this.host = host; this.onPick = onPick;
    this.timers = [];
    new ResizeObserver(() => { if (this.report && this.isTall() !== this.tall) this.render(this.report, this.selected); }).observe(host);
  }
  isTall() { return this.host.clientWidth < 720; }

  render(report, selected) {
    this.stop();
    this.report = report; this.selected = selected; this.tall = this.isTall();
    const L = (this.plan = layout(report, this.tall));
    const pad = 22, tail = this.tall ? 90 : 205;
    const w = (this.tall ? L.breadth : L.length + tail) + pad * 2, h = (this.tall ? L.length + tail : L.breadth) + pad * 2;
    const svg = el("svg", { viewBox: `${-pad} ${-pad} ${w} ${h}`, class: "asm", role: "group", "aria-label": `Assembly drawing of ${report.agents.length} agents and ${report.joints.length} joints. Each joint is a button.` });
    const room = this.host.clientWidth || w;
    svg.style.width = `${Math.max(Math.min(w * 1.25, room), w * (this.tall ? 0.94 : 0.72))}px`;
    svg.append(el("defs", {}, el("pattern", { id: "hatch", width: 7, height: 7, patternUnits: "userSpaceOnUse", patternTransform: "rotate(45)" }, el("line", { x1: 0, y1: 0, x2: 0, y2: 7, class: "hatch-line" }))));
    const shafts = el("g"), bodies = el("g"), tags = el("g");
    this.layer = el("g", { class: "trace", "aria-hidden": "true" });
    this.runs = new Map(); this.tags = new Map();

    for (const p of L.parts.values()) {
      const g = el("g", { class: `part${p.peer ? " peer" : ""}${p === L.front ? " front" : ""}` });
      const [x0, y0] = L.at(p.u0, p.v0), [x1, y1] = L.at(p.u1, p.v1);
      const x = Math.min(x0, x1), y = Math.min(y0, y1), bw = Math.abs(x1 - x0), bh = Math.abs(y1 - y0);
      g.append(el("title", {}, `${p.name}${p.peer ? ", a partner network on another site" : ""}`), el("path", { d: outline(p, L.at), class: "body" }));
      // Section lining along the face that receives answers.
      if (p.kids.length && !this.tall) g.append(el("rect", { x: x + 14, y: y + 1, width: 9, height: bh - 2, fill: "url(#hatch)" }));
      const inset = p.kids.length && !this.tall ? 34 : 15;
      const rows = p.lines.length, top = y + (bh - (22 + (rows ? 6 + rows * 19 : 0))) / 2 + (this.tall ? 21 : 16);
      const max = Math.floor((bw - inset - 8) / 7.9);
      g.append(el("text", { x: x + inset, y: top, class: "part-name" }, clip(p.name.replace(/_/g, " "), max)));
      p.lines.forEach((t, i) => {
        const ty = top + 24 + i * 19;
        if (!(i === MAX_TOOLS)) g.append(el("path", { d: `M${x + inset} ${ty - 9}h10l-5 8z`, class: "datum" }));
        g.append(el("text", { x: x + inset + (i === MAX_TOOLS ? 0 : 16), y: ty, class: "tool-name" }, clip(t.replace(/_/g, " "), max)));
      });
      bodies.append(g);
      for (const k of p.kids) {
        const r = run(k.part, k, p, L.at, L.tall), v = k.joint.verdict;
        this.runs.set(k.joint.id, r.d);
        shafts.append(el("path", { d: r.d, class: `shaft ${v}` }), el("path", { d: r.d, class: `bore ${v}` }));
        tags.append(this.tag(k.joint, r.tag));
      }
    }
    // The assembly's own output: the answer the visitor reads.
    const f = L.front, [ax, ay] = L.at(f.u1 + 13, f.v), [bx, by] = L.at(f.u1 + 46, f.v);
    this.out = `M${ax} ${ay}L${bx} ${by}`;
    bodies.append(el("path", { d: this.out, class: "out" }),
      el("path", { d: this.tall ? `M${bx - 6} ${by - 2}l6 11l6 -11z` : `M${bx - 2} ${by - 6}l11 6l-11 6z`, class: "out-head" }),
      el("text", { x: this.tall ? bx : bx + 16, y: this.tall ? by + 28 : by + 5, class: "out-name", "text-anchor": this.tall ? "middle" : "start" }, this.tall ? "The visitor’s answer" : "Visitor’s answer"));
    svg.append(shafts, bodies, this.layer, tags);
    this.host.replaceChildren(svg);
  }

  tag(joint, [x, y]) {
    const text = VERDICTS[joint.verdict].label, w = text.length * 7.9 + 30;
    const g = el("g", { class: `tag ${joint.verdict}${joint.id === this.selected ? " on" : ""}`, role: "button", tabindex: 0, "data-joint": joint.id,
      "aria-pressed": String(joint.id === this.selected), "aria-label": `Joint ${joint.id}, ${joint.childLabel} to ${joint.parent}: ${VERDICTS[joint.verdict].label}` },
      el("rect", { x: x - w / 2 - 4, y: y - 20, width: w + 8, height: 40, class: "hit" }),
      el("path", { d: `M${x - w / 2 + 8} ${y - 13}H${x + w / 2}V${y + 13}H${x - w / 2 + 8}L${x - w / 2} ${y + 5}V${y - 5}Z`, class: "card" }),
      el("circle", { cx: x - w / 2 + 9, cy: y, r: 2.6, class: "eyelet" }),
      el("text", { x: x + 6, y: y + 5, "text-anchor": "middle" }, text));
    const pick = () => this.onPick(joint.id);
    g.addEventListener("click", pick);
    g.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(); this.host.querySelector(`[data-joint="${joint.id}"]`)?.focus(); } });
    return g;
  }

  stop() { this.timers.forEach(clearTimeout); this.timers = []; this.layer?.replaceChildren(); }

  /**
   * Run a wrong figure from a joint towards the visitor.
   * @param {object} joint  @param {string[]} path  agents it passes  @param {object|null} piece
   * @param {string|null} caughtAt  the agent that stops it, if one does
   */
  trace(joint, path, piece, caughtAt) {
    this.stop();
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const legs = [this.runs.get(joint.id)];
    for (let i = 1; i < path.length; i++) {
      const j = this.report.joints.find((x) => x.parent === path[i] && x.child === path[i - 1]);
      legs.push(this.runs.get(j?.id));
    }
    const LEG = 620;
    let t = 0;
    const later = (fn) => { if (still) fn(); else this.timers.push(setTimeout(fn, t)); };
    const draw = (d, kind) => {
      const p = el("path", { d, class: `leak ${kind || ""}`, pathLength: 1 });
      if (!still) p.classList.add("run");
      this.layer.prepend(p);
    };
    for (let i = 0; i < path.length; i++) {
      const name = path[i], d = legs[i];
      if (d) later(() => draw(d));
      t += LEG;
      const stopped = name === caughtAt;
      later(() => this.note(name, stopped ? `re-reads it: ${piece?.rightText || "caught here"}` : piece?.steps?.[name] || "passes it on", stopped));
      if (stopped) return;
      t += 260;
    }
    later(() => draw(this.out, "end"));
  }

  note(name, text, good) {
    const p = this.plan.parts.get(name);
    const [x0, y0] = this.plan.at(p.u0, p.v0), [x1, y1] = this.plan.at(p.u1, p.v1);
    const x = Math.min(x0, x1), y = Math.min(y0, y1), bw = Math.abs(x1 - x0), bh = Math.abs(y1 - y0);
    const label = clip(text, Math.floor((bw + (this.tall ? -14 : 30)) / 7.2)), w = this.tall ? bw : Math.max(label.length * 7.3 + 18, 60);
    // On a phone the space under a part belongs to its joint, so the note sits on the part.
    const nh = this.tall && p.lines.length ? bh - 50 : 24;
    const tx = x, ty = this.tall ? y + bh - nh : y + bh + 4;
    this.layer.append(el("path", { d: outline(p, this.plan.at), class: `hit-part${good ? " good" : ""}` }),
      el("rect", { x: tx, y: ty, width: w, height: nh, class: `note${good ? " good" : ""}` }), el("text", { x: tx + 9, y: ty + nh / 2 + 5, class: "note-text" }, label));
  }
}
