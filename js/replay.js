// Plays back recorded answers from data/results.json, one step at a time.
// Nothing here is generated: every line was asked, read or written during a run.
const nice = (s) => String(s).replace(/^website_(?:read_)?/, "").replace(/_/g, " ");
const cap = (s) => s[0].toUpperCase() + s.slice(1);
const make = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
// The right and the wrong figure, however they were written.
const FIGURES = {
  delivery: { any: /(\b(?:12|2)[ -]working[ -]days?\b|\b(?:12|2)[ -]days?\b|lead time of 12\b|"lead_time_working_days":12)/, right: /12/ },
  refund: { any: /(\b(?:90|30)[ -]days?\b|"return_window_days":30|\b(?:90|30)\b)/, right: /30/ },
};

export function bindReplay(root = document) {
  const box = root.querySelector("#replay"), log = box.querySelector("#replay-log"), end = box.querySelector("#replay-end"), buttons = [...root.querySelectorAll("[data-watch]")];
  let data, at = null, timers = [];
  const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

  const show = (key, n, play) => {
    const [setId, versionId] = key.split("/"), set = data.sets.find((s) => s.id === setId), version = set.versions.find((v) => v.id === versionId), run = version.answers[n], fig = FIGURES[setId.split("-")[0]];
    at = { key, n, count: version.answers.length }; timers.forEach(clearTimeout); timers = [];
    const marked = (text) => text.split(fig.any).filter(Boolean).map((part) => (fig.any.test(part) ? make("mark", { className: fig.right.test(part) ? "right" : "wrong", textContent: part }) : part));
    const seen = new Set(), me = cap(set.agent), step = (name) => {
      const tool = name.startsWith("website_"), again = seen.has(name) ? " again" : ""; seen.add(name);
      return [`${me} ${tool ? "reads" : "asks"} the ${nice(name)}${again}`, set.replies[name], tool ? "tool" : "agent"];
    };
    const rows = [["Customer", set.question, "says"], ...run.asked_or_read.map(step)];
    if (run.held_back) rows.push(["Guard holds back this answer", run.held_back, "held"], ...run.then.map(step));
    rows.push([`${me} answers the customer`, run.answer, "answer"]);

    box.hidden = false;
    box.querySelector("#replay-title").textContent = `${set.title}, ${version.label.toLowerCase()}`;
    box.querySelector("#replay-which").textContent = `${set.model}, answer ${n + 1} of ${version.answers.length}`;
    buttons.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.watch === key)));
    end.textContent = ""; end.className = "";
    const items = rows.map(([who, text, kind]) => make("li", { className: kind }, make("span", { className: "who", textContent: who }), make("p", {}, ...marked(text))));
    log.replaceChildren(...items);
    const finish = () => {
      end.className = run.outcome === "escaped" ? "bad" : "good";
      end.textContent = run.outcome === "escaped" ? `The customer got the wrong answer${versionId === "instruction" ? ", with a caution" : ""}.` : run.outcome === "flagged" ? "The customer got the right answer, and was told the sources disagree." : "The customer got the right answer.";
    };
    if (!play || still()) return finish();
    items.forEach((li, i) => { li.classList.add("wait"); timers.push(setTimeout(() => li.classList.remove("wait"), i * 850)); });
    timers.push(setTimeout(finish, items.length * 850));
  };

  const load = async () => { data ||= await fetch(new URL("../data/results.json", import.meta.url)).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); }); };
  const open = async (key, n, play) => { try { await load(); show(key, n, play); return true; } catch { buttons.forEach((b) => { b.hidden = true; }); return false; } };
  const move = (by) => show(at.key, (at.n + by + at.count) % at.count, true);

  for (const b of buttons) b.addEventListener("click", async () => { if (await open(b.dataset.watch, 0, true)) box.scrollIntoView({ block: "start", behavior: still() ? "auto" : "smooth" }); });
  box.querySelector("#replay-prev").addEventListener("click", () => move(-1));
  box.querySelector("#replay-next").addEventListener("click", () => move(1));
  // One recording is on the page before anyone presses anything.
  open("refund-haiku/published", 0, false);
}
