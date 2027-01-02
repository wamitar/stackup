// Plays back recorded answers from data/results-delivery.json, one step at a time.
// Nothing here is generated: every line was asked, read or written during the run.
const nice = (s) => String(s).replace(/^website_/, "").replace(/_/g, " ");
const make = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const FIGURE = /(\b(?:12|2)[ -]working[ -]days?\b|\b2-day\b|\b12-day\b|lead time of 12\b|"lead_time_working_days":12)/;

/** Colour the right and the wrong lead time wherever they appear. */
const marked = (text) => text.split(FIGURE).filter(Boolean).map((part) => (FIGURE.test(part) ? make("mark", { className: part.includes("12") ? "right" : "wrong", textContent: part }) : part));

export function bindReplay(root = document) {
  const box = root.querySelector("#replay"), log = box.querySelector("#replay-log"), end = box.querySelector("#replay-end");
  const buttons = [...root.querySelectorAll("[data-watch]")];
  let data, at = [0, 0], timers = [];
  const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

  const steps = (version, answer) => {
    const seen = new Set();
    return [
      ["Customer", data.question, "says"],
      ...answer.asked_or_read.map((name) => {
        const tool = name.startsWith("website_"), again = seen.has(name) ? " again" : ""; seen.add(name);
        return [`Quote desk ${tool ? "reads" : "asks"} the ${nice(name)}${again}`, data.replies[name], tool ? "tool" : "agent"];
      }),
      ["Quote desk answers the customer", answer.answer, "answer"],
    ];
  };

  const show = (v, n, play) => {
    at = [v, n]; timers.forEach(clearTimeout); timers = [];
    const version = data.versions[v], answer = version.answers[n], rows = steps(version, answer);
    box.hidden = false;
    box.querySelector("#replay-title").textContent = `${version.version}, answer ${n + 1} of ${version.answers.length}`;
    buttons.forEach((b, i) => b.setAttribute("aria-pressed", String(i === v)));
    end.textContent = ""; end.className = "";
    const items = rows.map(([who, text, kind]) => make("li", { className: kind }, make("span", { className: "who", textContent: who }), make("p", {}, ...marked(text))));
    log.replaceChildren(...items);
    const finish = () => {
      end.className = answer.outcome === "escaped" ? "bad" : "good";
      const warned = version.version === "Instruction only";
      end.textContent = answer.outcome === "escaped" ? `The customer got the wrong date${warned ? ", with a caution" : ""}.` : "The customer got the right lead time, and was told the sources disagree.";
    };
    if (!play || still()) { finish(); return; }
    items.forEach((li, i) => { li.classList.add("wait"); timers.push(setTimeout(() => li.classList.remove("wait"), i * 850)); });
    timers.push(setTimeout(finish, items.length * 850));
  };

  const load = async () => { data ||= await fetch(new URL("../data/results-delivery.json", import.meta.url)).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); }); };
  const open = async (v, n, play) => { try { await load(); show(v, n, play); return true; } catch { buttons.forEach((b) => { b.hidden = true; }); return false; } };
  const move = (by) => { const count = data.versions[at[0]].answers.length; show(at[0], (at[1] + by + count) % count, true); };

  buttons.forEach((b, i) => b.addEventListener("click", async () => {
    if (await open(i, 0, true)) box.scrollIntoView({ block: "start", behavior: still() ? "auto" : "smooth" });
  }));
  box.querySelector("#replay-prev").addEventListener("click", () => move(-1));
  box.querySelector("#replay-next").addEventListener("click", () => move(1));
  // Have the first recording on the page before anyone presses anything.
  open(0, 0, false);
}
