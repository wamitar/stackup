// The 3D assembly. Agents are machined housings, tools are gauges on top of them, and
// answers run between them through glass pipes. A checked joint has a valve fitted.
// EDIT ME: the look is set by LOOK. Positions come from layout() in drawing.js.
import * as T from "./vendor/three.js";
import { layout } from "./drawing.js";
import { VERDICTS } from "./stackup.js";

const LOOK = { metal: 0x1f2226, dark: 0x8d939b, clean: 0x9fb4c4, wrong: 0xff2a12, check: 0x0b6b57, pipe: 0.2, high: 1.05 };
const S = 1 / 52;
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const clip = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

export const canRender3D = () => { try { const c = document.createElement("canvas"); return !!c.getContext("webgl2"); } catch { return false; } };

export class Stage {
  constructor(host, onPick) {
    this.host = host; this.onPick = onPick; this.jobs = new Set(); this.before = new Map(); this.view = { x: 0, y: 0, zoom: 1 };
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
    this.camera = new T.PerspectiveCamera(5, 1, 5, 1500);
    this.glow = new T.PointLight(LOOK.wrong, 0, 7, 1.6); this.scene.add(this.glow);
    this.mats = {
      metal: new T.MeshPhysicalMaterial({ color: LOOK.metal, metalness: 0.15, roughness: 0.62, clearcoat: 0.12, clearcoatRoughness: 0.6, envMapIntensity: 0.55 }),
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
    Promise.all([document.fonts?.load('600 20px "Archivo"'), document.fonts?.load('600 20px "Instrument Sans"')]).then(() => this.report && !this.jobs.size && this.render(this.report, this.selected, this.piece));
    host.tabIndex = 0; host.setAttribute("role", "group"); host.setAttribute("aria-label", "3D assembly. Plus and minus zoom, arrow keys move the view when zoomed in, 0 resets it.");
    r.domElement.addEventListener("webglcontextrestored", () => this.report && this.render(this.report, this.selected, this.piece));
    this.bindView();
  }

  isTall() { return this.host.clientWidth < 960; }
  still() { return matchMedia("(prefers-reduced-motion: reduce)").matches; }

  render(report, selected, piece) {
    this.stop();
    const newPick = this.selected && this.selected !== selected;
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
    for (const p of L.parts.values()) this.parts.set(p.id, this.housing(p));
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
    this.sun.position.set(-6, 26, -8); this.sun.target.position.set(1, 0, 0);
    if (!same) this.look({ x: 0, y: 0, zoom: 1 });
    if (this.follower) this.follower.classList.toggle("glide", !!(same && newPick) && !this.still());
    this.size(); this.draw();
  }

  /** One agent: a housing with its name machined into the lid, a sight glass and gauges. */
  housing(p) {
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
    x.font = `500 ${fs * 0.72}px "Archivo", "Instrument Sans", sans-serif`; x.fillStyle = p.peer ? "#4b5159" : "#c6cbd2";
    p.lines.forEach((t, i) => x.fillText(clip(t.replace(/_/g, " "), Math.floor((room - 0.4 * px) / (fs * 0.37))), left, y0 + (0.37 + i * 0.3) * px));
    const tex = new T.CanvasTexture(cv); tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 16;
    const lid = new T.Mesh(new T.PlaneGeometry(w, d), new T.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false })); lid.userData.own = true;
    lid.rotation.x = -Math.PI / 2; lid.position.y = top + 0.004; g.add(lid);
    // Sight glass along the front edge: this is where a wrong answer shows.
    const len = w - 0.6, zg = d / 2 - 0.24;
    const well = new T.Mesh(new T.RoundedBoxGeometry(len, 0.1, 0.17, 3, 0.05), this.mats.well); well.position.set(0, top - 0.03, zg); g.add(well);
    const fill = new T.Mesh(new T.RoundedBoxGeometry(len - 0.05, 0.1, 0.12, 3, 0.05), this.mats.wrong); fill.position.set(0, top - 0.012, zg); fill.visible = false; g.add(fill);
    // One gauge at the end of each tool's line: an agent with no gauge cannot read anything for itself.
    p.lines.forEach((_, i) => {
      const dial = new T.Group(), ring = new T.Mesh(new T.CylinderGeometry(0.135, 0.145, 0.1, 40), this.mats.dark), face = new T.Mesh(new T.CircleGeometry(0.108, 36), this.mats.face), hand = new T.Mesh(new T.BoxGeometry(0.022, 0.1, 0.01), this.mats.well);
      face.rotation.x = -Math.PI / 2; face.position.y = 0.052; hand.geometry.translate(0, 0.035, 0); hand.rotation.set(-Math.PI / 2, 0, 0.9 - i * 0.8); hand.position.y = 0.058;
      dial.add(ring, face, hand); dial.position.set(w / 2 - 0.36, top + 0.05, -d / 2 + (y0 / px) + 0.37 + i * 0.3); dial.traverse((o) => { o.castShadow = true; }); g.add(dial);
    });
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
    const isCheck = (x) => x === "held", was = isCheck(this.before.get(j.id)), on = isCheck(v), moves = same && was !== on && !this.still();
    if (v !== "open") {
      const { g, spin } = this.valve(run, t, on ? this.mats.check : this.mats.ghost, on ? this.mats.dark : this.mats.ghost, on);
      if (on && moves) this.animate(900, (q) => { const e = 1 - (1 - q) ** 4; g.position.y = spot.y + (1 - e) * 3.4; g.scale.setScalar(1 + (1 - e) * 0.9); spin.rotation.y = -(1 - e) * 9; }, null, true);
    }
    const pin = this.pin(spot.clone().add(this.tall ? new T.Vector3(0.5, 0, 0) : new T.Vector3(0, 0, -0.46)), `joint ${v}`, "button");
    pin.append(Object.assign(document.createElement("span"), { textContent: VERDICTS[v].label })); pin.title = `${j.childLabel} to ${j.parent}`.replace(/_/g, " "); pin.type = "button"; pin.dataset.joint = j.id;
    pin.setAttribute("aria-pressed", String(j.id === this.selected)); pin.setAttribute("aria-label", `${j.childLabel} to ${j.parent}: ${VERDICTS[v].label}`);
    pin.addEventListener("click", () => { this.onPick(j.id); this.host.querySelector(`[data-joint="${j.id}"]`)?.focus({ preventScroll: true }); });
    if (was && !on && moves) this.liftOff(run, t, spot, pin);
    this.pipes.set(j.id, { ...run, stop: t, j });
  }

  /** The valve that stands for a check. A working one also gets a stem and a handwheel. */
  valve(run, t, main, trim, wheeled) {
    const g = new T.Group(), spin = new T.Group(), dir = run.curve.getTangentAt(t);
    const body = this.along(new T.Mesh(new T.CylinderGeometry(0.34, 0.34, 0.62, 40), main), run.curve, t); body.position.set(0, 0, 0); g.add(body);
    for (const s of [-1, 1]) { const ring = new T.Mesh(new T.CylinderGeometry(0.4, 0.4, 0.1, 40), trim); ring.quaternion.copy(body.quaternion); ring.position.copy(dir).multiplyScalar(0.33 * s); g.add(ring); }
    if (wheeled) {
      const stem = new T.Mesh(new T.CylinderGeometry(0.06, 0.06, 0.45, 16), trim); stem.position.y = 0.5;
      const wheel = new T.Mesh(new T.TorusGeometry(0.28, 0.05, 14, 44), main); wheel.rotation.x = Math.PI / 2; spin.position.y = 0.72; spin.add(wheel);
      for (const a of [0, Math.PI / 2]) { const bar = new T.Mesh(new T.BoxGeometry(0.54, 0.05, 0.05), main); bar.rotation.y = a; spin.add(bar); }
      g.add(stem, spin);
    }
    g.position.copy(run.curve.getPointAt(t)); g.traverse((o) => { o.castShadow = wheeled; }); this.world.add(g);
    return { g, spin };
  }

  /** A check that has been removed unscrews, rises off the pipe and fades away. */
  liftOff(run, t, spot, pin) {
    const mats = [this.mats.check, this.mats.dark].map((m) => { const c = m.clone(); c.transparent = true; return c; });
    const { g, spin } = this.valve(run, t, ...mats, true), stage = this.host.parentElement;
    // The label and the button wait, so they do not cover the check as it leaves.
    const show = (yes) => { pin.classList.toggle("waiting", !yes); stage.classList.toggle("lifting", !yes); };
    show(false);
    g.traverse((o) => { o.castShadow = false; o.userData.own = !!o.isMesh; o.renderOrder = 4; });
    this.animate(1100, (q) => {
      const e = q * q * (3 - 2 * q); g.position.y = spot.y + 2.6 * e; g.scale.setScalar(1 + e * 0.8); spin.rotation.y = q * 9;
      for (const m of mats) m.opacity = 1 - ease(Math.max((q - 0.2) / 0.8, 0));
      if (q > 0.7) show(true);
    }, () => { g.visible = false; show(true); }, true);
  }

  pin(point, cls, tag = "div") { const e = document.createElement(tag); e.className = `pin ${cls}`; e.point = point; this.pins.append(e); return e; }

  setRead(wrong, warned = false) {
    // Reserve room for the longer of the two answers, so neither is ever cut off.
    this.warned = warned; const show = (bad) => this.writeRead(bad);
    let wide = 0; for (const bad of [true, false]) { show(bad); wide = Math.max(wide, this.read.offsetWidth); }
    show(wrong); this.read.w = wide; this.read.h = this.read.offsetHeight;
  }

  writeRead(wrong) {
    const p = this.piece, text = p ? (wrong ? p.shownWrong || p.wrongText : p.shownRight || p.rightText) : wrong ? "Wrong answer" : "Answer";
    this.read.className = `pin readout${wrong ? " bad" : ""}`; this.read.replaceChildren(Object.assign(document.createElement("span"), { textContent: wrong && this.warned ? "Told, but marked “not checked”" : "The visitor is told" }), Object.assign(document.createElement("b"), { textContent: text }));
  }

  /** Fit the whole assembly, its labels and the answer inside the stage, whatever its size. */
  size() {
    const w = this.host.clientWidth, h = this.host.clientHeight; if (!w || !h) return;
    this.gl.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); this.gl.setSize(w, h, false);
    for (const e of this.pins.children) if (e === this.read) { const bad = e.classList.contains("bad"); this.setRead(bad, this.warned); } else { e.w = e.offsetWidth; e.h = e.offsetHeight; }
    const cam = this.camera, b = this.box, v = this.view;
    cam.aspect = w / h; cam.updateProjectionMatrix();
    const dir = new T.Vector3(0, 1, 0); cam.up.set(0, 0, -1); // looking straight down
    const pts = [];
    for (const p of this.parts.values()) for (const x of [-1, 1]) for (const z of [-1, 1]) for (const y of [0, 1.85]) pts.push(new T.Vector3(p.c.x + (x * p.w) / 2, y, p.c.z + (z * p.d) / 2));
    const target = new T.Vector3(b.cx, 0.4, b.cz), pad = Math.min(24, w * 0.04), px = new T.Vector3(), py = new T.Vector3();
    let dist = 140; const foot = this.tall ? 46 : 0; // room for the zoom buttons on narrow screens
    const aim = () => { cam.position.copy(target).addScaledVector(dir, dist); cam.lookAt(target); cam.updateMatrixWorld(); px.setFromMatrixColumn(cam.matrixWorld, 0); py.setFromMatrixColumn(cam.matrixWorld, 1); };
    for (let i = 0; i < 40; i++) {
      aim();
      let l = 1e9, r = -1e9, t = 1e9, u = -1e9;
      const grow = (x, y, x2 = x, y2 = y) => { l = Math.min(l, x); r = Math.max(r, x2); t = Math.min(t, y); u = Math.max(u, y2); };
      for (const p of pts) { const q = this.toPx(p, w, h); grow(q.x, q.y); }
      for (const e of this.pins.children) { const q = this.pinBox(e, w, h); grow(q.x, q.y, q.x + e.w, q.y + e.h); }
      const unit = (2 * Math.tan((cam.fov * Math.PI) / 360) * dist) / h;
      target.addScaledVector(px, ((l + r) / 2 - w / 2) * unit).addScaledVector(py, -((t + u) / 2 - (h - foot) / 2) * unit);
      const fit = Math.max((r - l) / (w - pad * 2), (u - t) / (h - foot - pad * 2));
      dist = Math.max(dist * (0.45 + 0.55 * fit), this.tall ? 63 : 73);
    }
    const unit = (2 * Math.tan((cam.fov * Math.PI) / 360) * dist) / h;
    dist /= v.zoom;
    target.addScaledVector(px, (-v.x * w * unit) / v.zoom).addScaledVector(py, (v.y * h * unit) / v.zoom);
    aim();
    this.placeFollower();
  }

  toPx(p, w, h) { const q = p.clone().project(this.camera); return { x: ((q.x + 1) / 2) * w, y: ((1 - q.y) / 2) * h }; }
  pinBox(e, w, h) {
    const q = this.toPx(e.point, w, h), joint = !!e.dataset.joint;
    if (this.tall) return { x: joint ? q.x : q.x - e.w / 2, y: q.y - e.h / 2 };
    return { x: joint ? q.x - e.w / 2 : q.x, y: joint ? q.y - e.h : q.y - e.h / 2 };
  }

  // ---------- moving the view ----------

  /** Change the view. It only moves when zoomed in, and never past the edge of the assembly. */
  look(change) {
    const v = this.view, was = v.zoom; Object.assign(v, change);
    v.zoom = Math.min(Math.max(v.zoom, 1), 4);
    const room = (v.zoom - 1) / 2, hold = (n) => Math.min(Math.max((n * v.zoom) / was, -room), room);
    v.x = hold(v.x); v.y = hold(v.y);
    this.host.classList.toggle("zoomed", v.zoom > 1);
    this.onView?.(v.zoom > 1);
    if (this.report) { this.size(); this.draw(); }
  }

  bindView() {
    const h = this.host, down = new Map(); let moved = false, pinch = 0;
    h.addEventListener("pointerdown", (e) => { if (e.target.closest("button") || e.button) return; down.set(e.pointerId, { x: e.clientX, y: e.clientY }); moved = false; pinch = 0; });
    h.addEventListener("pointermove", (e) => {
      const was = down.get(e.pointerId); if (!was) return;
      const dx = e.clientX - was.x, dy = e.clientY - was.y;
      if (!moved && Math.hypot(dx, dy) < 5) return;
      if (!moved) { moved = true; try { h.setPointerCapture(e.pointerId); } catch { /* the pointer has gone */ } if (this.view.zoom > 1) h.classList.add("moving"); }
      down.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const share = 1 / down.size, v = this.view, next = { x: v.x + (dx / h.clientWidth) * share, y: v.y + (dy / h.clientHeight) * share };
      if (down.size === 2) { const [a, b] = [...down.values()], gap = Math.hypot(a.x - b.x, a.y - b.y); if (pinch) next.zoom = (v.zoom * gap) / pinch; pinch = gap; }
      this.look(next);
    });
    const up = (e) => { down.delete(e.pointerId); pinch = 0; if (!down.size) h.classList.remove("moving"); };
    h.addEventListener("pointerup", up); h.addEventListener("pointercancel", up);
    h.addEventListener("click", (e) => { if (!moved && !e.target.closest("button")) this.hit(e); moved = false; });
    // Pinching a trackpad, or Ctrl and the wheel. A plain wheel still scrolls the page.
    h.addEventListener("wheel", (e) => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); this.look({ zoom: this.view.zoom * Math.exp(-e.deltaY * 0.006) }); }, { passive: false });
    h.addEventListener("keydown", (e) => {
      if (e.target !== h) return;
      const v = this.view, k = { ArrowLeft: { x: v.x + 0.1 }, ArrowRight: { x: v.x - 0.1 }, ArrowUp: { y: v.y + 0.1 }, ArrowDown: { y: v.y - 0.1 }, "+": { zoom: v.zoom * 1.25 }, "=": { zoom: v.zoom * 1.25 }, "-": { zoom: v.zoom / 1.25 }, 0: { x: 0, y: 0, zoom: 1 } }[e.key];
      if (k) { e.preventDefault(); this.look(k); }
    });
  }

  // ---------- the button that follows the chosen handover ----------

  /** Keep an element beside the selected joint. It glides when the selection changes. */
  follow(el) { this.follower = el; el.classList.add("follows"); }

  /** Pick the side of the label that covers the least. */
  placeFollower() {
    const el = this.follower, pin = [...this.pins.children].find((e) => e.dataset.joint === this.selected);
    if (!el || !pin) return;
    const w = this.host.clientWidth, h = this.host.clientHeight, at = this.pinBox(pin, w, h), fw = el.offsetWidth, fh = el.offsetHeight, g = 8;
    if (!fw) { this.beside = null; return; }
    const others = [...this.pins.children].filter((e) => e !== pin).map((e) => ({ ...this.pinBox(e, w, h), w: e.w, h: e.h }));
    const name = [...this.parts.values()].map((p) => { const a = this.toPx(new T.Vector3(p.c.x - p.w / 2, 1.1, p.c.z - p.d / 2), w, h), b = this.toPx(new T.Vector3(p.c.x + p.w / 2, 1.1, p.c.z + p.d / 2), w, h); return { x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y }; });
    const over = (x, y, r) => Math.max(0, Math.min(x + fw, r.x + r.w) - Math.max(x, r.x)) * Math.max(0, Math.min(y + fh, r.y + r.h) - Math.max(y, r.y));
    const mid = (pin.w - fw) / 2, sides = [[mid, -fh - g], [mid, pin.h + g], [pin.w + g, (pin.h - fh) / 2], [-fw - g, (pin.h - fh) / 2], [0, -fh - g], [pin.w - fw, -fh - g], [0, pin.h + g]];
    let best, low = 1e12;
    sides.forEach(([dx, dy], i) => {
      const x = at.x + dx, y = at.y + dy, out = Math.max(0, 6 - x) + Math.max(0, x + fw + 6 - w) + Math.max(0, 6 - y) + Math.max(0, y + fh + 6 - h);
      const cost = others.reduce((s, r) => s + over(x, y, r) * 3, 0) + name.reduce((s, r) => s + over(x, y, r), 0) + out * 400 + i;
      if (cost < low) { low = cost; best = [dx, dy]; }
    });
    this.beside = best;
  }

  draw() {
    this.gl.render(this.scene, this.camera);
    const w = this.host.clientWidth, h = this.host.clientHeight;
    for (const e of this.pins.children) {
      const q = this.pinBox(e, w, h);
      e.style.transform = `translate(${q.x.toFixed(1)}px, ${q.y.toFixed(1)}px)`;
      if (e.dataset.joint === this.selected && this.follower && this.beside) {
        const x = Math.min(Math.max(q.x + this.beside[0], 6), w - this.follower.offsetWidth - 6), y = Math.min(Math.max(q.y + this.beside[1], 6), h - this.follower.offsetHeight - 6);
        this.follower.style.visibility = q.x + e.w < 0 || q.x > w || q.y + e.h < 0 || q.y > h ? "hidden" : "";
        this.follower.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      }
    }
  }

  animate(ms, step, after, settle = false) {
    const job = { start: 0, ms, step, after, settle }; this.jobs.add(job);
    if (this.ticking) return; this.ticking = true;
    const tick = (now) => {
      for (const j of [...this.jobs]) { j.start ||= now; const q = Math.min((now - j.start) / j.ms, 1); j.step(q); if (q === 1) { this.jobs.delete(j); j.after?.(); } }
      this.draw(); if (this.jobs.size) requestAnimationFrame(tick); else this.ticking = false;
    };
    requestAnimationFrame(tick);
  }

  stop() {
    // A check that is still arriving or leaving goes straight to its end, never left in mid-air.
    for (const j of this.jobs) if (j.settle) { j.step(1); j.after?.(); }
    this.jobs.clear();
    for (const p of this.parts?.values() || []) p.fill.visible = false;
    for (const r of [...(this.pipes?.values() || []), ...(this.outlet ? [this.outlet] : [])]) r.wrong.visible = false;
    this.glow.intensity = 0; if (this.read) this.setRead(false);
  }

  /** Choose the nearest pipe when someone clicks the assembly itself. */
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
    if (!stopped) steps.push({ ...flow(this.outlet), after: () => { this.setRead(true, joint.verdict === "labelled"); if (joint.verdict === "labelled") this.size(); } });
    const fade = () => { if (this.still()) { this.glow.intensity = 0; this.draw(); } else this.animate(700, (q) => { this.glow.intensity = 9 * (1 - q); }); };
    if (this.still()) { for (const s of steps) { s.step(1); s.after?.(); } fade(); return; }
    const next = () => { const s = steps.shift(); if (!s) return fade(); this.animate(s.ms, s.step, () => { s.after?.(); next(); }); };
    next();
  }
}
