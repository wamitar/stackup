// The 3D assembly. Agents are machined housings, tools are gauges on top of them, and
// answers run between them through glass pipes. A checked joint has a valve fitted.
// EDIT ME: the look is set by LOOK. Positions come from layout() in drawing.js.
import * as T from "./vendor/three.js";
import { layout } from "./drawing.js";
import { VERDICTS } from "./stackup.js";

const LOOK = { metal: 0x33373d, dark: 0x8d939b, clean: 0x9fb4c4, wrong: 0xff2a12, check: 0x0b6b57, pipe: 0.2, high: 1.05 };
const S = 1 / 52;
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const clip = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

export const canRender3D = () => { try { const c = document.createElement("canvas"); return !!c.getContext("webgl2"); } catch { return false; } };

export class Stage {
  constructor(host, onPick) {
    this.host = host; this.onPick = onPick; this.jobs = new Set(); this.before = new Map();
    const r = (this.gl = new T.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" }));
    r.toneMapping = T.NeutralToneMapping; r.toneMappingExposure = 1.02;
    r.shadowMap.enabled = true; r.shadowMap.type = T.PCFSoftShadowMap;
    r.domElement.setAttribute("aria-hidden", "true");
    this.pins = document.createElement("div"); this.pins.className = "pins";
    host.replaceChildren(r.domElement, this.pins);
    this.scene = new T.Scene();
    const pm = new T.PMREMGenerator(r);
    this.scene.environment = pm.fromScene(new T.RoomEnvironment(), 0.03).texture;
    this.scene.environmentIntensity = 1.05;
    const sun = (this.sun = new T.DirectionalLight(0xffffff, 2.3));
    sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.radius = 7; sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
    this.scene.add(sun, sun.target);
    this.camera = new T.PerspectiveCamera(24, 1, 0.5, 400);
    this.glow = new T.PointLight(LOOK.wrong, 0, 7, 1.6); this.scene.add(this.glow);
    this.mats = {
      metal: new T.MeshPhysicalMaterial({ color: LOOK.metal, metalness: 0.7, roughness: 0.42, clearcoat: 0.35, clearcoatRoughness: 0.35 }),
      dark: new T.MeshStandardMaterial({ color: LOOK.dark, metalness: 0.95, roughness: 0.28 }),
      ghost: new T.MeshPhysicalMaterial({ color: 0xffffff, metalness: 0, roughness: 0.25, transparent: true, opacity: 0.45 }),
      glass: new T.MeshPhysicalMaterial({ color: 0xffffff, metalness: 0, roughness: 0.03, transparent: true, opacity: 0.13, clearcoat: 1, envMapIntensity: 1.5, depthWrite: false }),
      clean: new T.MeshStandardMaterial({ color: LOOK.clean, roughness: 0.35, transparent: true, opacity: 0.7 }),
      wrong: new T.MeshStandardMaterial({ color: 0x3a0500, emissive: LOOK.wrong, emissiveIntensity: 0.82, roughness: 0.55, envMapIntensity: 0.3 }),
      check: new T.MeshPhysicalMaterial({ color: LOOK.check, metalness: 0.35, roughness: 0.3, clearcoat: 0.7 }),
      well: new T.MeshStandardMaterial({ color: 0x15171a, roughness: 0.5, metalness: 0.3 }),
      face: new T.MeshBasicMaterial({ color: 0xf1f2f3, toneMapped: false }),
    };
    new ResizeObserver(() => { if (!this.report) return; if (this.isTall() !== this.tall) this.render(this.report, this.selected, this.piece); else { this.size(); this.draw(); } }).observe(host);
    document.fonts?.load('600 20px "Archivo"').then(() => this.report && !this.jobs.size && this.render(this.report, this.selected, this.piece));
    host.addEventListener("click", (e) => { if (e.target === r.domElement) this.hit(e); });
  }

  isTall() { return this.host.clientWidth < 720; }
  still() { return matchMedia("(prefers-reduced-motion: reduce)").matches; }

  render(report, selected, piece) {
    this.stop();
    const same = this.report && this.report.joints.map((j) => j.childLabel).join() === report.joints.map((j) => j.childLabel).join();
    Object.assign(this, { report, selected, piece, tall: this.isTall() });
    if (this.world) { this.scene.remove(this.world); this.world.traverse((o) => { o.geometry?.dispose(); if (o.userData.own) { o.material.map?.dispose(); o.material.dispose(); } }); }
    const w = (this.world = new T.Group()); this.scene.add(w);
    const L = layout(report, this.tall);
    // Large networks get a taller stage, and their labels fold to dots until chosen.
    this.host.parentElement.style.minHeight = !this.tall && L.breadth > 420 ? "640px" : "";
    this.pins.classList.toggle("many", report.joints.length > 4);
    const cu = L.length / 2, cv = L.breadth / 2;
    this.at = (u, v, y = 0) => (this.tall ? new T.Vector3((v - cv) * S, y, (u - cu) * S) : new T.Vector3((u - cu) * S, y, (v - cv) * S));
    this.parts = new Map(); this.pipes = new Map(); this.pins.replaceChildren();
    for (const p of L.parts.values()) this.parts.set(p.id, this.housing(p, p === L.front));
    for (const p of L.parts.values()) for (const k of p.kids) this.pipe(k, p, same);
    const f = L.front, out = this.line(this.at(f.u1 - 2, f.v, 0.52), this.at(f.u1 + (this.tall ? 40 : 74), f.v, 0.52));
    this.outlet = out;
    const tip = this.at(f.u1 + (this.tall ? 74 : 98), f.v, 0.52);
    this.read = this.pin(tip, "readout"); this.setRead(false);
    for (const j of report.joints) this.before.set(j.id, j.verdict);
    const box = { x: ((this.tall ? L.breadth : L.length + 200) / 2) * S, z: ((this.tall ? L.length + 90 : L.breadth) / 2) * S };
    this.box = { ...box, cx: this.tall ? 0 : 76 * S, cz: this.tall ? 42 * S : 0 };
    const floor = new T.Mesh(new T.PlaneGeometry(200, 200), new T.ShadowMaterial({ opacity: 0.2 }));
    floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; w.add(floor);
    const reach = Math.max(box.x, box.z) + 3, sc = this.sun.shadow.camera;
    Object.assign(sc, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: 90 }); sc.updateProjectionMatrix();
    this.sun.position.set(-9, 24, -10); this.sun.target.position.set(1, 0, 0);
    this.size(); this.draw();
  }

  /** One agent: a housing with its name machined into the lid, a sight glass and gauges. */
  housing(p, front) {
    const a = this.at(p.u0, p.v0), b = this.at(p.u1, p.v1), c = a.clone().add(b).multiplyScalar(0.5);
    const w = Math.abs(b.x - a.x), d = Math.abs(b.z - a.z), h = LOOK.high, g = new T.Group();
    g.position.set(c.x, 0, c.z); this.world.add(g);
    const body = new T.Mesh(new T.RoundedBoxGeometry(w, h, d, 5, 0.16), p.peer ? this.mats.ghost : this.mats.metal);
    body.position.y = h / 2 + 0.08; body.castShadow = !p.peer; body.receiveShadow = true; g.add(body);
    const plinth = new T.Mesh(new T.RoundedBoxGeometry(w - 0.3, 0.2, d - 0.3, 2, 0.06), this.mats.dark); plinth.position.y = 0.1; plinth.castShadow = true; if (!p.peer) g.add(plinth);
    const top = h + 0.085, hasTools = p.lines.length > 0;
    // Name and tools, as a label on the lid so it keeps the lid's perspective.
    const px = 150, cv = document.createElement("canvas"); cv.width = Math.round(w * px); cv.height = Math.round(d * px);
    const x = cv.getContext("2d"), fs = 0.33 * px, left = 0.3 * px;
    x.fillStyle = p.peer ? "#15181c" : "#fff"; x.textBaseline = "middle"; x.font = `600 ${fs}px "Archivo", "Instrument Sans", sans-serif`;
    const name = p.name.replace(/_/g, " "), room = cv.width - left * 1.6;
    const size = Math.min(fs, (fs * room) / x.measureText(name).width); x.font = `600 ${Math.max(size, fs * 0.66)}px "Archivo", "Instrument Sans", sans-serif`;
    const y0 = hasTools ? 0.4 * px : cv.height * 0.38; x.fillText(clip(name, 34), left, y0);
    x.font = `500 ${fs * 0.72}px "Archivo", "Instrument Sans", sans-serif`; x.fillStyle = p.peer ? "#4b5159" : "#b4bac2";
    p.lines.forEach((t, i) => x.fillText(clip(t.replace(/_/g, " "), Math.floor(room / (fs * 0.37))), left, y0 + (0.37 + i * 0.3) * px));
    const tex = new T.CanvasTexture(cv); tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 16;
    const lid = new T.Mesh(new T.PlaneGeometry(w, d), new T.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false })); lid.userData.own = true;
    lid.rotation.x = -Math.PI / 2; lid.position.y = top + 0.004; g.add(lid);
    // Sight glass along the front edge: this is where a wrong answer shows.
    const len = w - 0.6, zg = d / 2 - 0.24;
    const well = new T.Mesh(new T.RoundedBoxGeometry(len, 0.1, 0.17, 3, 0.05), this.mats.well); well.position.set(0, top - 0.03, zg); g.add(well);
    const fill = new T.Mesh(new T.RoundedBoxGeometry(len - 0.05, 0.1, 0.12, 3, 0.05), this.mats.wrong); fill.position.set(0, top - 0.012, zg); fill.visible = false; g.add(fill);
    // One gauge for each tool: an agent with no gauge cannot read anything for itself.
    const n = Math.min(p.lines.length, 3);
    for (let i = 0; i < n; i++) {
      const gz = -d / 2 + 0.12, gx = w / 2 - 0.42 - i * 0.62, dial = new T.Group();
      const ring = new T.Mesh(new T.CylinderGeometry(0.27, 0.27, 0.18, 48), this.mats.well), face = new T.Mesh(new T.CircleGeometry(0.215, 40), this.mats.face), hand = new T.Mesh(new T.BoxGeometry(0.032, 0.18, 0.012), this.mats.wrong);
      const stem = new T.Mesh(new T.CylinderGeometry(0.07, 0.09, 0.3, 20), this.mats.dark); stem.position.y = -0.3;
      ring.rotation.x = Math.PI / 2; face.position.z = 0.092; hand.geometry.translate(0, 0.07, 0); hand.position.z = 0.1; hand.rotation.z = 0.9 - i * 0.7; hand.material = this.mats.well;
      dial.add(ring, face, hand); const tilt = new T.Group(); tilt.add(dial); dial.rotation.x = -0.62; tilt.add(stem);
      tilt.position.set(gx, top + 0.42, gz); tilt.traverse((o) => { o.castShadow = true; }); g.add(tilt);
    }
    if (front) { const band = new T.Mesh(new T.RoundedBoxGeometry(w + 0.03, 0.09, d + 0.03, 3, 0.04), this.mats.dark); band.position.y = 0.34; g.add(band); }
    return { p, g, fill, len: len - 0.05, c, w, d };
  }

  line(from, to) {
    const dir = this.tall ? new T.Vector3(0, 0, 1) : new T.Vector3(1, 0, 0), reach = Math.max(Math.abs(this.tall ? to.z - from.z : to.x - from.x) * 0.52, 0.2);
    const curve = new T.CubicBezierCurve3(from, from.clone().addScaledVector(dir, reach), to.clone().addScaledVector(dir, -reach), to);
    const tube = (r, m, seg = 64) => { const t = new T.Mesh(new T.TubeGeometry(curve, seg, r, 20), m); this.world.add(t); return t; };
    const clean = tube(LOOK.pipe * 0.62, this.mats.clean), glass = tube(LOOK.pipe, this.mats.glass), wrong = tube(LOOK.pipe * 0.68, this.mats.wrong);
    glass.castShadow = true; glass.renderOrder = 3; wrong.visible = false;
    for (const t of [0, 1]) { const c = new T.Mesh(new T.CylinderGeometry(LOOK.pipe * 1.5, LOOK.pipe * 1.5, 0.16, 32), this.mats.dark); this.along(c, curve, t); c.castShadow = true; this.world.add(c); }
    return { curve, wrong, clean };
  }

  along(o, curve, t) {
    o.position.copy(curve.getPointAt(t)); const d = curve.getTangentAt(t);
    o.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), d); return o;
  }

  pipe(k, parent, same) {
    const c = k.part, j = k.joint, run = this.line(this.at(c.u1 - 1, c.v, 0.52), this.at(parent.u0 + 1, k.v, 0.52));
    const t = 0.4, v = j.verdict, spot = run.curve.getPointAt(t);
    if (v !== "open") {
      const g = new T.Group(), on = v === "held" || v === "labelled";
      const body = this.along(new T.Mesh(new T.CylinderGeometry(0.34, 0.34, 0.62, 40), on ? this.mats.check : this.mats.ghost), run.curve, t); body.position.set(0, 0, 0);
      g.add(body);
      for (const s of [-1, 1]) { const ring = new T.Mesh(new T.CylinderGeometry(0.4, 0.4, 0.1, 40), on ? this.mats.dark : this.mats.ghost); ring.quaternion.copy(body.quaternion); ring.position.copy(run.curve.getTangentAt(t)).multiplyScalar(0.33 * s); g.add(ring); }
      if (on) {
        const stem = new T.Mesh(new T.CylinderGeometry(0.06, 0.06, 0.45, 16), this.mats.dark); stem.position.y = 0.5;
        const wheel = new T.Mesh(new T.TorusGeometry(0.28, 0.05, 14, 44), this.mats.check); wheel.rotation.x = Math.PI / 2; const spin = new T.Group(); spin.position.y = 0.72; spin.add(wheel);
        for (const a of [0, Math.PI / 2]) { const bar = new T.Mesh(new T.BoxGeometry(0.54, 0.05, 0.05), this.mats.check); bar.rotation.y = a; spin.add(bar); }
        g.add(stem, spin);
        g.position.copy(spot);
        if (same && !["held", "labelled"].includes(this.before.get(j.id)) && !this.still()) {
          this.animate(900, (q) => { const e = 1 - (1 - q) ** 4; g.position.y = spot.y + (1 - e) * 3.4; spin.rotation.y = -(1 - e) * 9; });
        }
      }
      g.position.copy(spot); g.traverse((o) => { o.castShadow = on; }); this.world.add(g);
    }
    const pin = this.pin(spot.clone().setY(v === "held" || v === "labelled" ? 1.62 : 1.05), `joint ${v}`, "button");
    pin.append(Object.assign(document.createElement("span"), { textContent: VERDICTS[v].label })); pin.title = `${j.childLabel} to ${j.parent}`.replace(/_/g, " "); pin.type = "button"; pin.dataset.joint = j.id;
    pin.setAttribute("aria-pressed", String(j.id === this.selected)); pin.setAttribute("aria-label", `${j.childLabel} to ${j.parent}: ${VERDICTS[v].label}`);
    pin.addEventListener("click", () => { this.onPick(j.id); this.host.querySelector(`[data-joint="${j.id}"]`)?.focus({ preventScroll: true }); });
    this.pipes.set(j.id, { ...run, stop: t, j });
  }

  pin(point, cls, tag = "div") { const e = document.createElement(tag); e.className = `pin ${cls}`; e.point = point; this.pins.append(e); return e; }

  setRead(wrong) {
    const p = this.piece, text = p ? (wrong ? p.shownWrong || p.wrongText : p.shownRight || p.rightText) : wrong ? "Wrong answer" : "Answer";
    this.read.className = `pin readout${wrong ? " bad" : ""}`; this.read.replaceChildren(Object.assign(document.createElement("span"), { textContent: "The visitor is told" }), Object.assign(document.createElement("b"), { textContent: text }));
  }

  size() {
    const w = this.host.clientWidth, h = this.host.clientHeight; if (!w || !h) return;
    this.gl.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); this.gl.setSize(w, h, false);
    const cam = this.camera, b = this.box, yaw = this.tall ? 0 : -0.16, pitch = this.tall ? 1.02 : 0.86;
    cam.aspect = w / h; cam.updateProjectionMatrix();
    const dir = new T.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
    const target = new T.Vector3(b.cx, 0.4, b.cz), pts = [];
    for (const x of [-1, 1]) for (const z of [-1, 1]) for (const y of [0, 1.9]) pts.push(new T.Vector3(b.cx + x * b.x, y, b.cz + z * b.z));
    let dist = 30;
    for (let i = 0; i < 14; i++) {
      cam.position.copy(target).addScaledVector(dir, dist); cam.lookAt(target); cam.updateMatrixWorld();
      const q = pts.map((p) => p.clone().project(cam)), xs = q.map((p) => p.x), ys = q.map((p) => p.y);
      const fit = Math.max((Math.max(...xs) - Math.min(...xs)) / 1.9, (Math.max(...ys) - Math.min(...ys)) / 1.78);
      const mx = (Math.max(...xs) + Math.min(...xs)) / 2, my = (Math.max(...ys) + Math.min(...ys)) / 2, half = Math.tan((cam.fov * Math.PI) / 360) * dist;
      target.addScaledVector(new T.Vector3().setFromMatrixColumn(cam.matrixWorld, 0), mx * half * cam.aspect).addScaledVector(new T.Vector3().setFromMatrixColumn(cam.matrixWorld, 1), my * half);
      dist = Math.max(dist * (0.3 + 0.7 * fit), this.tall ? 14 : 17);
    }
  }

  draw() {
    this.gl.render(this.scene, this.camera);
    const w = this.host.clientWidth, h = this.host.clientHeight;
    for (const e of this.pins.children) { const p = e.point.clone().project(this.camera); e.style.transform = `translate(${((p.x + 1) / 2) * w}px, ${((1 - p.y) / 2) * h}px) translate(${e.classList.contains("readout") && !this.tall ? "0" : "-50%"}, -50%)`; }
  }

  animate(ms, step, after) {
    const job = { start: 0, ms, step, after }; this.jobs.add(job);
    if (this.ticking) return; this.ticking = true;
    const tick = (now) => {
      for (const j of [...this.jobs]) { j.start ||= now; const q = Math.min((now - j.start) / j.ms, 1); j.step(q); if (q === 1) { this.jobs.delete(j); j.after?.(); } }
      this.draw(); if (this.jobs.size) requestAnimationFrame(tick); else this.ticking = false;
    };
    requestAnimationFrame(tick);
  }

  stop() {
    this.jobs.clear();
    for (const p of this.parts?.values() || []) p.fill.visible = false;
    for (const r of [...(this.pipes?.values() || []), ...(this.outlet ? [this.outlet] : [])]) r.wrong.visible = false;
    this.glow.intensity = 0; if (this.read) this.setRead(false);
  }

  hit(e) {
    const r = this.host.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top; let best, near = 46;
    for (const [id, run] of this.pipes) for (const t of [0.15, 0.3, 0.45, 0.6, 0.8]) { const p = run.curve.getPointAt(t).project(this.camera), d = Math.hypot(((p.x + 1) / 2) * r.width - x, ((1 - p.y) / 2) * r.height - y); if (d < near) { near = d; best = id; } }
    if (best) this.onPick(best);
  }

  /** Run a wrong answer from a joint to the visitor, or to the check that stops it. */
  trace(joint, path, piece, caughtAt) {
    this.stop();
    const steps = [];
    const flow = (run, to = 1) => ({ ms: 750 * to + 150, step: (q) => { const n = run.wrong.geometry.index.count; run.wrong.visible = true; run.wrong.geometry.setDrawRange(0, Math.floor((n * q * to) / 120) * 120); this.glow.position.copy(run.curve.getPointAt(Math.max(q * to, 0.001))); this.glow.position.y += 0.5; this.glow.intensity = 9; } });
    const fill = (part) => ({ ms: 620, step: (q) => { part.fill.visible = true; const k = Math.max(ease(q), 0.02); part.fill.scale.x = k; part.fill.position.x = (-part.len / 2) * (1 - k); this.glow.position.set(part.c.x + part.w * (q - 0.5), 1.5, part.c.z + part.d / 2); } });
    let stopped = false;
    path.forEach((name, i) => {
      if (stopped) return;
      const run = i === 0 ? this.pipes.get(joint.id) : [...this.pipes.values()].find((r) => r.j.parent === name && r.j.child === path[i - 1]);
      if (name === caughtAt) { if (run) steps.push(flow(run, i === 0 ? run.stop : 1)); stopped = true; return; }
      if (run) steps.push(flow(run)); steps.push(fill(this.parts.get(name)));
    });
    if (!stopped) steps.push({ ...flow(this.outlet), after: () => this.setRead(true) });
    const fade = () => { if (this.still()) { this.glow.intensity = 0; this.draw(); } else this.animate(700, (q) => { this.glow.intensity = 9 * (1 - q); }); };
    if (this.still()) { for (const s of steps) { s.step(1); s.after?.(); } fade(); return; }
    const next = () => { const s = steps.shift(); if (!s) return fade(); this.animate(s.ms, s.step, () => { s.after?.(); next(); }); };
    next();
  }
}
