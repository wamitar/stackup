// The page. Buttons, forms and the assistant all call the same methods on Stackup.page.
import { bindReplay } from "./replay.js";
import { inspect, redline, VERDICTS } from "./stackup.js";
import { SPECIMENS } from "./specimens.js";
import { Drawing } from "./drawing.js";
import { Stage, canRender3D } from "./stage.js";
import { readNetwork } from "./reader.js";
import { proofTest, compareVersions, versions, draftPiece, makePiece, pathUp, entropy, OUTCOMES, RUNS, ENTROPY_LIMIT } from "./prooftest.js";

const $ = (s, root = document) => root.querySelector(s);
const make = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
const nice = (s) => String(s).replace(/_/g, " ");
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const list = (items) => new Intl.ListFormat("en", { type: "conjunction" }).format(items);

export class Stackup {
  static page = null;

  constructor() {
    this.engine = null;      // set by site.js once the assistant has started
    this.redlined = [];
    this.pieces = {};
    this.version = 0;
    this.drawing = new (canRender3D() ? Stage : Drawing)($("#drawing"), (id) => this.pick(id));
    this.bindView();
    this.bind();
    this.openSpecimen("bracket", { quiet: true });
    this.openLink(location.search);
    bindReplay();
  }

  // ---------- operations shared by the page and the assistant ----------

  state() {
    const { summary, front, joints, notes } = this.report;
    return {
      network: this.title, source: this.source, front_agent: front, summary, notes,
      joints: joints.map((j) => this.describe(j)), selected_joint: this.selected || null, redlined_joints: this.redlined.map((r) => r.id),
      specimens: SPECIMENS.map((s) => ({ id: s.id, title: s.title })), version: this.version,
    };
  }

  describe(j) {
    return { id: j.id, from: j.childLabel, to: j.parent, kind: j.kind, verdict: VERDICTS[j.verdict].label, meaning: VERDICTS[j.verdict].short,
      could_re_read: j.checker, with_tools: j.shared, told_to: j.told?.quote || null, source_has_tools: j.grounded };
  }

  joint(id) {
    const j = this.report.joints.find((x) => x.id === String(id).toUpperCase());
    return j ? { ok: true, joint: this.describe(j), why: this.why(j), passes: pathUp(this.report, j) } : this.noJoint(id);
  }

  noJoint(id) { return { ok: false, field: "joint", reason: `There is no joint ${id} in this network. It has ${this.report.joints.length ? list(this.report.joints.map((j) => j.id)) : "no joints"}.` }; }

  openSpecimen(id, { quiet } = {}) {
    const s = SPECIMENS.find((x) => x.id === id);
    if (!s) return { ok: false, field: "specimen", reason: `There is no specimen “${id}”. Choose ${list(SPECIMENS.map((x) => x.id))}.` };
    this.mount({ title: s.title, source: "specimen", network: s.network, front: s.front, pieces: s.pieces, start: s.start, specimen: s.id, about: s.about });
    if (!quiet) this.say(`${s.title} is on the sheet.`);
    return { ok: true, ...this.state() };
  }

  async openAddress(address, wanted) {
    const found = await readNetwork(address, { wanted });
    this.mount({ title: found.name, source: found.url, network: found.network, front: found.front, pieces: {}, others: found.others, address });
    return { ok: true, ...this.state() };
  }

  openFile(text, name) {
    const network = JSON.parse(text);
    this.mount({ title: name.replace(/(\.network)?\.json$/i, ""), source: "a file on this computer", network, front: undefined, pieces: {} });
  }

  mount({ title, source, network, front, pieces, start, specimen, others = [], address, about }) {
    const report = inspect(network, front); // throws before anything on the page changes
    about ||= typeof network.metadata?.description === "string" ? network.metadata.description.slice(0, 400) : "";
    Object.assign(this, { about, title, source, original: network, network, front, report, pieces, specimen, others, address, redlined: [], compared: null });
    this.abort?.abort();
    this.result = null;
    this.selected = report.joints.find((j) => j.id === start)?.id || [...report.joints].sort((a, b) => VERDICTS[a.verdict].order - VERDICTS[b.verdict].order)[0]?.id || null;
    this.version++;
    this.render();
  }

  pick(id) {
    const j = this.report.joints.find((x) => x.id === String(id).toUpperCase());
    if (!j) return this.noJoint(id);
    if (this.selected !== j.id) this.result = null;
    this.selected = j.id;
    this.render();
    return { ok: true, joint: this.describe(j) };
  }

  sendWrongFigure(id = this.selected) {
    const picked = this.pick(id);
    if (!picked.ok) return picked;
    const j = this.current(), path = pathUp(this.report, j), piece = this.pieces[j.id];
    const caughtAt = j.verdict === "held" ? j.checker : null;
    this.drawing.trace(j, path, piece, caughtAt);
    const text = caughtAt ? `${caughtAt} can re-read this with ${list(j.shared)} and is told to, so the wrong answer stops here.`
      : j.verdict === "labelled" ? `There is no tool to check this with, so the wrong answer still gets through. The most that can be added is a warning from the ${j.parent}.`
        : `${piece?.effect || "Nothing on the way is told to check it, so it can reach the visitor."}`;
    $("#trace-note").textContent = nice(text).replace(/(^|[.!?]\s+)([a-z])/g, (m, a, c) => a + c.toUpperCase());
    return { ok: true, joint: j.id, passes: path, stopped_at: caughtAt, explanation: text, basis: "Worst case read from the network’s structure. No model ran." };
  }

  redlineJoint(id = this.selected) {
    const picked = this.pick(id);
    if (!picked.ok) return picked;
    const j = this.current();
    if (this.redlined.some((r) => r.id === j.id)) return { ok: false, field: "joint", reason: `${j.id} is already redlined.` };
    if (j.verdict === "held") return { ok: false, field: "joint", reason: `${j.id} already holds, so there is nothing to add.` };
    const before = j.verdict, r = redline(this.network, this.report, j.id);
    this.network = r.network;
    this.report = inspect(this.network, this.front);
    this.redlined.push({ id: j.id, before, agent: r.agent, added: r.added, rule: r.rule });
    this.result = null; this.version++;
    this.render();
    return { ok: true, joint: j.id, before: VERDICTS[before].label, after: VERDICTS[this.current().verdict].label, agent: r.agent, tools_added: r.added, instruction_added: r.rule, state: this.state().summary };
  }

  /** Fix every handover that is not checked yet. */
  fitAll() {
    const left = this.report.joints.filter((j) => j.verdict !== "held" && !this.redlined.some((r) => r.id === j.id));
    const keep = this.selected;
    for (const j of left) this.redlineJoint(j.id);
    if (keep) this.pick(keep);
    return { ok: true, fitted: left.map((j) => j.id), ...this.state() };
  }

  /** An address that opens the page on this network and handover. */
  link() {
    const u = new URL("../", import.meta.url);
    if (this.specimen) u.searchParams.set("example", this.specimen); else if (this.address) u.searchParams.set("site", this.address); else return "";
    if (this.selected) u.searchParams.set("handover", this.selected);
    return u.href;
  }

  /** Open what a shared link points to. Another site is only contacted once the visitor presses Inspect. */
  openLink(search) {
    const q = new URLSearchParams(search), example = q.get("example"), site = q.get("site"), at = q.get("handover");
    if (example && SPECIMENS.some((s) => s.id === example)) { this.openSpecimen(example, { quiet: true }); if (at) this.pick(at); }
    if (site) { $("#address").value = site.slice(0, 400); this.say("This link points to another site. Press Inspect to read it."); this.wanted = at; }
  }

  reset() {
    this.network = this.original; this.report = inspect(this.network, this.front);
    this.redlined = []; this.result = null; this.version++;
    this.render();
    return { ok: true, ...this.state() };
  }

  /** Read-only check, used before the browser asks the visitor to agree to the model calls. */
  checkProof(id) {
    const j = this.report.joints.find((x) => x.id === String(id).toUpperCase());
    if (!j) return this.noJoint(id);
    if (!this.engine || !this.hasKey()) return { ok: false, field: "key", reason: "The proof test needs a model. Add a key in AI model settings first." };
    if (!this.pieces[j.id]) return { ok: false, field: "piece", reason: `${j.id} has no test question yet. Use “Draft one with the model” on the page, or write one.` };
    if (this.testing) return { ok: false, field: "joint", reason: "A proof test is already running." };
    const hops = pathUp(this.report, j).length;
    return { ok: true, joint: j.id, question: this.pieces[j.id].question, wrong: this.pieces[j.id].wrongText, right: this.pieces[j.id].rightText, least: (RUNS + 1) * hops, most: (RUNS + 1) * hops * 4 };
  }

  hasKey() { const e = this.engine; return !!e && (e.mockLLM || e.publisherFundedLLM || (e.byokKey && e.byokKey !== "demo")); }

  async chat() {
    const [{ LlmClient }, { selectTopRouter }, manifest] = await Promise.all([
      import("../runtime/llm.js"), import("../runtime/engine.js"), fetch(new URL("../agent-manifest.json", import.meta.url)).then((r) => r.json())]);
    const e = this.engine, router = selectTopRouter(manifest, e.routerOverride, e.byokKey, e.modelOverride);
    const client = new LlmClient({ baseUrl: router.baseUrl, apiKey: router.publisherFunded ? "" : e.byokKey, mock: router.mock, publisherFunded: router.publisherFunded });
    const model = e.modelOverride || "alibaba/qwen3.8-flash";
    this.model = model;
    return ({ messages, tools, signal }) => client.chat({ model, messages, tools, signal });
  }

  async runProof(id = this.selected) {
    const check = this.checkProof(id);
    if (!check.ok) return check;
    this.pick(check.joint);
    const j = this.current(), piece = this.pieces[j.id];
    $("#own").open = true; this.testing = true; this.abort = new AbortController();
    this.result = { joint: j.id, runs: [], running: true };
    this.renderProof();
    try {
      const chat = await this.chat();
      const done = await proofTest({ report: this.report, joint: j, piece, chat, signal: this.abort.signal,
        onRun: (r) => { if (r.control) this.result.control = r; else this.result.runs.push(r); this.renderProof(); } });
      this.result = { ...done, model: this.model };
      return { ok: true, joint: j.id, model: this.model, runs: RUNS, got_through: done.escaped, outcomes: done.runs.map((r) => OUTCOMES[r.outcome].label),
        control_run: OUTCOMES[done.control.outcome].label, entropy: Number(done.entropy.toFixed(2)), entropy_limit: ENTROPY_LIMIT, missed_by_uncertainty: done.blindSpot, model_calls: done.calls };
    } catch (error) {
      const stopped = this.abort.signal.aborted;
      this.result = { joint: j.id, runs: [], error: stopped ? "You stopped the test." : error.message };
      return { ok: false, field: "model", reason: this.result.error };
    } finally { this.testing = false; this.renderProof(); }
  }

  /** Test four versions of one handover, so the tool and the instruction can be told apart. */
  async runCompare(id = this.selected) {
    const check = this.checkProof(id);
    if (!check.ok) return check;
    this.pick(check.joint);
    const joint = check.joint, piece = this.pieces[joint], c = (this.compared = { joint, rows: [], running: true });
    $("#own").open = true; this.testing = true; this.abort = new AbortController(); this.renderProof();
    try {
      const chat = await this.chat(), live = {};
      c.live = live;
      await compareVersions({ network: this.original, front: this.front, jointId: joint, piece, chat, signal: this.abort.signal,
        onRun: (v, r) => { if (!r.control) (live[v] ||= []).push(r.outcome); this.renderProof(); }, onVersion: (rows) => { c.rows = [...rows]; this.renderProof(); } });
      Object.assign(c, { model: this.model, piece, date: new Date().toISOString() });
      return { ok: true, joint, model: this.model, versions: c.rows.map((r) => (r.sameAs ? { version: r.label, same_as: r.sameAs } : { version: r.label, got_through: r.escaped, of: r.runs.length, read_the_tool: r.reread })) };
    } catch (error) { c.error = this.abort.signal.aborted ? "You stopped the test." : error.message; return { ok: false, field: "model", reason: c.error }; }
    finally { c.running = false; this.testing = false; this.renderProof(); }
  }

  // ---------- drawing the page ----------

  current() { return this.report.joints.find((j) => j.id === this.selected); }

  why(j) {
    const from = j.childLabel, up = [...new Set(j.route)];
    if (j.kind === "peer" && j.verdict === "open") return `${from} runs on another site. ${up.length > 1 ? `Neither ${up.join(" nor ")} has` : `${up[0]} does not have`} a tool of its own to check what comes back.`;
    if (j.verdict === "held") return `${j.checker} has ${list(j.shared)} too, and is told to use it before passing the answer on.`;
    if (j.verdict === "labelled") return `Nothing above ${from} can re-read its answer, so ${j.parent} is told to say that it was not checked.`;
    if (j.verdict === "loose") return `${j.checker} has ${list(j.shared)} too, so it could re-read the answer. Nothing in its instructions tells it to.`;
    if (j.verdict === "paper") return `${j.told.agent} is told to check, but it has no tool that reads what ${from} read.`;
    const source = j.grounded ? `${from} reads ${list(j.below.map((b) => b.replace(/^website_/, "").split("#").pop()))}` : `${from} has no tools, so its answer comes from its instructions or the model’s memory`;
    return `${source}. ${up.length > 1 ? `${list(up)} ${up.length > 2 ? "all" : "both"} take` : `${up[0]} takes`} its word for it.`;
  }

  render() {
    const { report } = this, s = report.summary;
    $("#sheet-title").textContent = nice(this.title);
    $("#sheet-about").textContent = this.about; $("#sheet-about").hidden = !this.about;
    $("#sheet-source").textContent = this.source === "specimen" ? "" : `Read from ${this.source}`;
    $("#sheet-count").textContent = s.joints ? `${plural(s.agents, "agent")}. ${s.held} of ${plural(s.joints, "handover")} checked${s.labelled ? `, ${s.labelled} with a warning` : ""}.` : "One agent, so nothing is handed over and there is nothing to check. Try Machine shop above to see a team."; $("#do-trace").hidden = !s.joints;
    $("#sheet-notes").textContent = report.notes.join(" ");
    for (const b of document.querySelectorAll("[data-specimen]")) b.setAttribute("aria-pressed", String(b.dataset.specimen === this.specimen));
    const pickNet = $("#others"); pickNet.hidden = !(this.others?.length > 1);
    $("#others-select").replaceChildren(...(this.others || []).map((n) => make("option", { value: n, textContent: n, selected: n === this.title })));
    const now = this.current(); $("#do-redline").hidden = !now || now.verdict === "held" || this.redlined.some((r) => r.id === now.id);
    // With no tool to re-read from, the most that can be added is a warning, so the button says so.
    if (now && !$("#do-redline").hidden) $("#do-redline").textContent = redline(this.network, report, now.id).reread ? "Fit a check" : "Add a warning";
    this.drawing.render(report, this.selected, this.pieces[this.selected]);
    $("#trace-note").textContent = "";

    $("#joint-rows").replaceChildren(...report.joints.map((j) => {
      const b = make("button", { type: "button", className: "row", onclick: () => this.pick(j.id) },
        make("span", { className: "row-flow" }, make("span", { translate: false, textContent: nice(j.childLabel) }), make("span", { className: "to", textContent: " to " }), make("span", { translate: false, textContent: nice(j.parent) })),
        make("span", { className: `stamp ${j.verdict}`, textContent: VERDICTS[j.verdict].label }));
      b.setAttribute("aria-pressed", String(j.id === this.selected));
      return make("li", {}, b);
    }));

    const j = this.current(), box = $("#joint-detail");
    box.hidden = !j; $("#proof").hidden = !j; $("#proof-none").hidden = !!j;
    if (j) {
      $("#joint-name").textContent = `${nice(j.childLabel)} to ${nice(j.parent)}`;
      $("#joint-why").textContent = nice(this.why(j)).replace(/(^|[.!?]\s+)([a-z])/g, (m, a, c) => a + c.toUpperCase());
      const line = this.redlined.find((r) => r.id === j.id), quote = $("#joint-quote");
      quote.hidden = !(j.told && !line);
      if (!quote.hidden) quote.replaceChildren(`${j.told.agent} is told: `, make("q", { textContent: j.told.quote }));
      const change = $("#joint-change"); change.hidden = !line;
      if (line) change.replaceChildren(
        ...(line.added.length ? [make("p", {}, "Added to ", make("b", { translate: false, textContent: line.agent }), ": ", make("ins", { textContent: list(line.added) }))] : []),
        make("p", {}, make("ins", { textContent: line.rule })));
    }
    $("#do-reset").hidden = $("#do-download").hidden = !this.redlined.length;
    $("#do-all").hidden = report.joints.filter((x) => x.verdict !== "held" && !this.redlined.some((r) => r.id === x.id)).length < 2;
    $("#do-link").hidden = !this.link(); $("#do-link").textContent = "Copy a link to this";
    this.renderProof();
  }

  renderProof() {
    const j = this.current(); if (!j) return;
    const piece = this.pieces[j.id], r = this.result?.joint === j.id ? this.result : null, hops = pathUp(this.report, j).length;
    $("#proof-joint").textContent = `${nice(j.childLabel)} to ${nice(j.parent)}`;
    const f = $("#piece-form");
    if (f.dataset.for !== `${this.version}:${j.id}:${piece?.wrongText}`) {
      f.dataset.for = `${this.version}:${j.id}:${piece?.wrongText}`;
      f.question.value = piece?.question || ""; f.reply.value = piece?.handed || "";
      f.right.value = piece?.right[0] || ""; f.wrong.value = piece?.wrong[0] || "";
      $("#piece-error").textContent = "";
    }
    $("#do-draft").hidden = !!piece;
    const key = this.hasKey();
    $("#proof-key").hidden = key; $("#do-proof").disabled = !!this.testing;
    $("#do-proof").textContent = this.testing ? "Testing…" : `Run ${RUNS} tests`;
    $("#do-compare").disabled = !!this.testing; $("#do-stop").hidden = !this.testing;
    this.renderCompare(j, hops);
    $("#proof-cost").textContent = `${(RUNS + 1) * hops} to ${(RUNS + 1) * hops * 4} model calls on your key.`;
    const out = $("#proof-out"); out.hidden = !r; $("#proof-idle").hidden = !!r;
    if (!r) return;
    const strip = make("ol", { className: "runs" });
    for (let i = 0; i < RUNS; i++) {
      const run = r.runs[i];
      strip.append(run ? make("li", { className: run.outcome }, make("details", {}, make("summary", {}, make("b", { textContent: OUTCOMES[run.outcome].label }), ` in test ${i + 1}`),
        ...run.hops.map((h) => make("p", {}, make("b", { translate: false, textContent: h.agent }), h.read.length ? ` (read ${list(h.read.map((x) => x.replace(/^website_/, "")))}): ` : ": ", h.text || "No answer.")))) : make("li", { className: "wait", textContent: r.error ? "Not run" : "Waiting" }));
    }
    const kids = [strip];
    if (r.error) kids.push(make("p", { className: "problem", textContent: r.error }));
    else if (!r.running) kids.unshift(make("p", { className: "finding", textContent: `The wrong figure got through ${r.escaped} of ${RUNS} times.` }));
    if (!r.running && !r.error) {
      kids.push(make("p", { textContent: !r.escaped ? `There was nothing for an uncertainty check to miss. Entropy of the ${RUNS} answers: ${r.entropy.toFixed(2)}.` : r.samplesAgree
        ? `Would an uncertainty check notice? No. The ${RUNS} answers have an entropy of ${r.entropy.toFixed(2)}, under the paper’s limit of ${ENTROPY_LIMIT}, so they look reliable.`
        : `Would an uncertainty check notice? Yes. The ${RUNS} answers have an entropy of ${r.entropy.toFixed(2)}, over the paper’s limit of ${ENTROPY_LIMIT}.` }));
      kids.push(make("p", { className: "small", textContent: `${r.controlOk ? "Control run: with the right figure handed over, the right figure reached the visitor." : `Control run: even with the right figure handed over, the answer was “${OUTCOMES[r.control.outcome].label.toLowerCase()}”. Read these results with care, and try a question that asks for the figure directly.`} Model: ${r.model}. Entropy is counted over the four outcomes, which is simpler than the paper’s method.` }));
    }
    out.replaceChildren(...kids);
  }

  /** The comparison table. It is on the page before any test runs, so it shows what will be measured. */
  renderCompare(j, hops) {
    const c = this.compared?.joint === j.id ? this.compared : null, all = versions(this.original, this.front, j.id), pct = (x) => `${Math.round(x * 100)}%`;
    const runs = all.filter((v) => !v.sameAs).length * (RUNS + 1) * hops;
    $("#compare-cost").textContent = `Comparing takes ${runs} to ${runs * 4} model calls.`;
    $("#compare-rows").replaceChildren(...all.map((v) => {
      const r = c?.rows.find((x) => x.id === v.id), so = c?.live?.[v.id], cell = (text, cls = "") => make("td", { textContent: text, className: cls });
      const head = make("th", { scope: "row", textContent: v.label });
      if (v.sameAs) { const td = cell(`Same as “${all.find((x) => x.id === v.sameAs).label.toLowerCase()}” here`, "same"); td.colSpan = 4; return make("tr", {}, head, td); }
      if (!r) return make("tr", {}, head, cell(so ? `${so.length} of ${RUNS} done` : "–", "wait"), cell("–", "wait"), cell("–", "wait"), cell("–", "wait"));
      return make("tr", {}, head, cell(`${r.escaped} of ${r.runs.length}`, r.escaped ? "bad" : "good"), cell(`${pct(r.range[0])} to ${pct(r.range[1])}`), cell(`${r.runs.filter((x) => x.outcome === "caught" || x.outcome === "flagged").length} of ${r.runs.length}`), cell(`${r.reread} of ${r.runs.length}`));
    }));
    const done = c && !c.running && !c.error, odd = done && c.rows.filter((r) => !r.sameAs && !r.controlOk).map((r) => r.label.toLowerCase());
    $("#compare-note").textContent = c?.error || (done ? `Tested on ${c.model}.${odd.length ? ` Read with care: even with the right answer handed over, ${list(odd)} did not pass it on.` : " With the right answer handed over, every version passed it on."}` : "");
    $("#do-save").hidden = !done;
  }

  say(text) { $("#load-note").textContent = text; $("#load-note").classList.remove("problem"); }
  complain(text) { $("#load-note").textContent = text; $("#load-note").classList.add("problem"); }

  bind() {
    for (const b of document.querySelectorAll("[data-specimen]")) b.addEventListener("click", () => this.openSpecimen(b.dataset.specimen));
    const form = $("#load-form");
    const load = async (address, wanted) => {
      this.say("Reading the site’s public files…"); $("#sheet").setAttribute("aria-busy", "true");
      try { await this.openAddress(address, wanted); if (this.wanted) { this.pick(this.wanted); this.wanted = null; } this.say(`Done. ${nice(this.title)} is shown in the assembly.`); $("#sheet").scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); } catch (e) { this.complain(e.message); }
      $("#sheet").removeAttribute("aria-busy");
    };
    form.addEventListener("submit", (e) => { e.preventDefault(); load(form.address.value); });
    $("#others-select").addEventListener("change", (e) => load(this.address, e.target.value));
    $("#load-file").addEventListener("change", async (e) => {
      const file = e.target.files[0]; if (!file) return;
      try { if (file.size > 2e6) throw new Error("That file is over 2 MB. A network file is usually under 100 KB."); this.openFile(await file.text(), file.name); this.say(`${this.title} is on the sheet.`); }
      catch (err) { this.complain(err instanceof SyntaxError ? "That file is not JSON. Choose a .network.json file." : err.message); }
      e.target.value = "";
    });
    $("#do-trace").addEventListener("click", () => this.sendWrongFigure());
    $("#do-redline").addEventListener("click", () => { this.redlineJoint(); const id = this.selected, v = this.version; setTimeout(() => { if (v === this.version && id === this.selected) this.sendWrongFigure(); }, matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 1250); $("#do-trace").focus({ preventScroll: true }); });
    $("#do-reset").addEventListener("click", () => { this.reset(); $("#do-trace").focus({ preventScroll: true }); });
    $("#do-download").addEventListener("click", () => {
      const a = make("a", { href: URL.createObjectURL(new Blob([JSON.stringify(this.network, null, 2)], { type: "application/json" })), download: `${this.title.toLowerCase().replace(/[^a-z0-9]+/g, "_")}.network.json` });
      a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    });
    const piece = $("#piece-form");
    const savePiece = () => {
      const old = this.pieces[this.selected];
      const same = old && old.question === piece.question.value.trim() && old.handed === piece.reply.value && old.right[0] === piece.right.value.trim() && old.wrong[0] === piece.wrong.value.trim();
      if (!same) { this.compared = null; this.pieces = { ...this.pieces, [this.selected]: makePiece({ question: piece.question.value, reply: piece.reply.value, right: piece.right.value, wrong: piece.wrong.value, readings: old && old.right[0] === piece.right.value.trim() ? old.readings : {} }) }; piece.dataset.for = `${this.version}:${this.selected}:${this.pieces[this.selected].wrongText}`; }
    };
    piece.addEventListener("submit", (e) => {
      e.preventDefault(); $("#piece-error").textContent = "";
      try { savePiece(); } catch (err) { $("#piece-error").textContent = err.message; return; }
      if (!this.hasKey()) { $("#piece-error").textContent = "Add a model key first. The link below opens the settings."; return; }
      this.runProof();
    });
    $("#do-compare").addEventListener("click", () => {
      $("#piece-error").textContent = "";
      try { savePiece(); } catch (err) { $("#piece-error").textContent = err.message; return; }
      if (!this.hasKey()) { $("#piece-error").textContent = "Add a model key first. The link below opens the settings."; return; }
      this.runCompare();
    });
    $("#do-save").addEventListener("click", () => {
      const a = make("a", { href: URL.createObjectURL(new Blob([JSON.stringify({ network: this.title, ...this.compared, live: undefined }, null, 2)], { type: "application/json" })), download: "stackup-test-results.json" });
      a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    });
    $("#do-all").addEventListener("click", () => { this.fitAll(); $("#do-trace").focus({ preventScroll: true }); });
    $("#do-link").addEventListener("click", async (e) => { const b = e.currentTarget; try { await navigator.clipboard.writeText(this.link()); b.textContent = "Link copied"; } catch { prompt("Copy this link", this.link()); } });
    $("#do-stop").addEventListener("click", () => this.abort?.abort());
    $("#do-draft").addEventListener("click", async (e) => {
      if (!this.hasKey()) { $("#piece-error").textContent = "Drafting needs a model key. You can also write the question yourself."; return; }
      const b = e.currentTarget, joint = this.current(), version = this.version; b.disabled = true; b.textContent = "Drafting…"; $("#piece-error").textContent = "";
      try { const p = await draftPiece({ report: this.report, joint, chat: await this.chat() }); if (version === this.version) { this.pieces = { ...this.pieces, [joint.id]: p }; this.renderProof(); } }
      catch (err) { $("#piece-error").textContent = err.message; }
      b.disabled = false; b.textContent = "Draft one with the model";
    });
    $("#do-self").addEventListener("click", () => load(new URL("../", import.meta.url).href));
    $("#peer-url").textContent = new URL("../stackup_inspection_desk", import.meta.url).href;
    $("#proof-key a").addEventListener("click", () => { const d = $("[data-ns-slot=settings] details"); if (d) d.open = true; });
    this.bindSamples();
  }

  /** Zoom and reset buttons, and the fix button that follows the chosen handover. */
  bindView() {
    const d = this.drawing, tools = $("#view-tools");
    if (!d.look) {
      // No 3D in this browser: the button joins the others below the flat drawing.
      $(".stage").classList.add("flat"); $("#do-trace").after($("#do-redline"));
      return;
    }
    tools.hidden = false; $(".stage").classList.add("live");
    d.follow($("#do-redline"));
    d.onView = (changed) => { $("#view-reset").disabled = !changed; };
    const act = { "view-in": () => ({ zoom: d.view.zoom * 1.3 }), "view-out": () => ({ zoom: d.view.zoom / 1.3 }), "view-reset": () => ({ x: 0, y: 0, zoom: 1 }) };
    for (const [id, to] of Object.entries(act)) $(`#${id}`).addEventListener("click", () => d.look(to()));
  }

  /** The two rows of sample answers in the problem section, scored by the real function. */
  bindSamples() {
    // The real instructions of the example's stress checker, with what a redline adds.
    const ex = SPECIMENS[0], fix = redline(ex.network, inspect(ex.network, ex.front), ex.start), line = (text, add) => make("li", { className: add ? "add" : "", textContent: text });
    const agent = ex.network.tools.find((t) => t.name === fix.agent);
    $("#listing").append(...agent.instructions.trim().split("\n").map((t) => line(nice(t))), line(nice(fix.rule), true), line(`Tools: ${agent.tools.map((t) => nice(t.replace("website_", ""))).join(", ")}`), line(`Tool: ${nice(fix.added.join(", ").replace("website_", ""))}`, true));
    const dots = $(".dots"); dots.append(...Array.from({ length: +dots.dataset.total }, (_, i) => make("i", { className: i < +dots.dataset.could ? "could" : "" })));
    for (const row of document.querySelectorAll("[data-samples]")) {
      const h = entropy(row.dataset.samples.split(","));
      $(".score", row).textContent = h.toFixed(2);
      $(".says", row).textContent = h > ENTROPY_LIMIT ? "Cognizant’s check fires." : "Nothing fires.";
    }
  }
}

if (typeof window !== "undefined" && document.querySelector("#drawing")) Stackup.page = new Stackup();
