// Stackup core: reads an agent network and inspects every joint in it.
// No dependencies, no page access. Runs in a browser, in Node and in a worker.
//
// A "joint" is a place where one agent's answer is handed to another agent.
// For each joint this file answers one question: if the answer handed over is wrong
// but stated with confidence, can anything above the joint find out?

/** Words that mean "look at it again", not "do a job called a check". */
const CHECK_VERB = /\b(?:double[- ]?check|cross[- ]?check|re[- ]?check|re[- ]?read|re[- ]?verify|re[- ]?run|recompute|verify|validate|reconcile|compare|confirm)\b/i;
/** Handing work to an agent is not the same as checking what it hands back. */
const DELEGATE = "(?:ask|asks|asking|call|calls|calling|delegate|delegates|delegating|route|routes|forward|consult|hand|hands)";
/** With the agent's own tool in the same sentence, these words also describe a check. */
const WEIGHS = /\b(?:differs?|different|disagrees?|match(?:es)?|agrees?|the same|against|do(?:es)? not trust|don['’]t trust|never trust|make sure|before (?:passing|repeating|quoting|relaying))\b/i;
/** Ways to name the other agent without using its name. */
const OTHER_AGENT = /\b(?:specialists?|sub-?agents?|(?:other|another|each|every|the) agents?)(?:['’]s?)?\b/i;
/** A sentence that forbids checking is not a check. "Do not reply until you verify it" does not forbid it. */
const CHECK_NEGATED = /\b(?:do not|don't|don’t|never|cannot|can't|can’t|no need to)\b(?:(?!\b(?:until|unless|before|without)\b)[^.]){0,40}\b(?:check|re[- ]?read|verify|validate|compare|confirm)\b/i;
/** The answer admits that a figure was passed on without being re-read. */
const LABELLED = /\b(?:not checked|unchecked|unverified|not verified)\b/i;

/** Tools whose name starts with one of these change something. They cannot confirm an answer. */
const ACTS = /^(?:website_)?(?:open|switch|add|remove|set|stage|hold|book|reserve|submit|send|highlight|load|navigate|go|goto|scroll|focus|select|toggle|clear|reset|start|create|update|delete|download|export|share|save|fill|apply|compose|generate|draft|build|run_demo)(?:_|-|$)/i;
export const canReadBack = (label) => !ACTS.test(String(label));

export const VERDICTS = {
  held: { label: "Checked", short: "An agent above can re-read it, and is told to", order: 4 },
  labelled: { label: "Warning only", short: "Nothing above can re-read it, and the answer says so", order: 3 },
  loose: { label: "Check not used", short: "An agent above could re-read it, but nothing tells it to", order: 2 },
  paper: { label: "Empty check", short: "Told to check, with nothing to check against", order: 1 },
  open: { label: "No check", short: "Nothing above can re-read it", order: 0 },
};

/** Expand {placeholders} from commondefs the way the browser runtime does: once. */
function expand(text, network) {
  const table = network?.commondefs?.replacement_strings || {};
  return String(text || "").replace(/\{([\w-]+)\}/g, (whole, key) =>
    Object.hasOwn(table, key) && typeof table[key] === "string" ? table[key] : whole);
}

/** Split instructions into sentences, keeping list items apart. */
function sentences(text) {
  return String(text).split(/(?<=[.!?])\s+|\n+/).map((s) => s.replace(/^[-*\s]+/, "").trim()).filter(Boolean);
}

const last = (name) => String(name).replace(/\/+$/, "").split("/").pop();
/** Match a name however it is written: shop_calendar, shop-calendar or shop calendar. */
const named = (name) => last(name).replace(/^website_/, "").split(/[_\s-]+/).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("[_\\s-]+");

/** Find a sentence about one child agent that matches a test. */
function sentenceAbout(text, child, test) {
  const label = new RegExp(named(child), "i");
  return sentences(text).find((s) => s.length < 600 && (label.test(s) || OTHER_AGENT.test(s)) && test(s)) || "";
}

/**
 * Find the sentence that tells an agent to check what `child` handed it, if there is one.
 * `tools` are the agent's own tools that could confirm the answer.
 */
export function checkSentence(text, child, tools = []) {
  const who = `(?:${named(child)}|${OTHER_AGENT.source})`, own = tools.length ? new RegExp(tools.map(named).join("|"), "i") : null;
  // Cut out what is the other agent's job ("ask X to verify it", "X will compare them",
  // "validate it with X") and what is asked of the visitor.
  const gap = "(?:(?!\\band\\b|\\bthen\\b|\\bbefore\\b)[^,;.]){0,60}?", rest = "(?:(?!,|;|\\bthen\\b|\\band\\b).)*";
  const handsOver = new RegExp(`\\b${DELEGATE}\\b${gap}${who}${rest}`, "i");
  const theirs = new RegExp([handsOver.source, `${who}\\s+(?:will|can|should|must|may|checks?|has|have)\\b${rest}`, `\\b\\w+\\b[^,;.]{0,60}\\b(?:with|using|via|by)\\s+(?:the\\s+)?${who}(?!['’\\w])`,
    "\\b(?:confirm|check|verify)\\b[^,;.]{0,20}\\bwith the (?:visitor|user|customer|reader|person)\\b"].join("|"), "gi");
  return sentenceAbout(text, child, (s) => {
    if (CHECK_NEGATED.test(s)) return false;
    // "To compare two plans, ask X" says when to call X. Only what follows could be a check.
    const over = /^(?:when|whenever|if|to|for)\b/i.test(s) && s.match(handsOver), mine = (over ? s.slice(over.index + over[0].length) : s).replace(theirs, " ");
    return CHECK_VERB.test(mine) || (!!own && own.test(mine) && WEIGHS.test(mine));
  });
}

/** Find the sentence that tells an agent to mark what `child` handed it as not checked. */
export function labelSentence(text, child) {
  return sentenceAbout(text, child, (s) => LABELLED.test(s));
}

/** Sort one entry of an agent's "tools" list into agent, peer or instrument. */
function sortRef(ref, agents) {
  if (ref && typeof ref === "object") {
    const at = ref.url || ref.action || ref.name || "tool";
    const names = Array.isArray(ref.tools) ? ref.tools : [];
    return names.length
      ? names.map((n) => ({ kind: "instrument", id: `${at}#${typeof n === "string" ? n : n?.name}`, label: String(typeof n === "string" ? n : n?.name) }))
      : [{ kind: "instrument", id: `${at}#*`, label: String(at).replace(/^https?:\/\//, "") }];
  }
  const name = String(ref);
  if (agents.has(name)) return [{ kind: "agent", id: name, label: name }];
  if (/^https?:\/\//i.test(name) || name.startsWith("/")) {
    return [{ kind: "peer", id: name, label: name.replace(/\/+$/, "").split("/").pop() || name }];
  }
  return [{ kind: "instrument", id: name, label: name.replace(/^website_/, "") }];
}

/** True when an instrument in one set is the same one as in the other. */
function sharedInstruments(a, b) {
  const out = [];
  for (const id of a) {
    const [host, tool] = id.split("#");
    for (const other of b) {
      const [h2, t2] = other.split("#");
      if (id === other || (tool && t2 && host === h2 && (tool === "*" || t2 === "*"))) { out.push(id); break; }
    }
  }
  return out;
}

/**
 * Inspect a network.
 * @param {object} network  A resolved .network.json document.
 * @param {string} [frontMan]  The entry agent, from agent-manifest.json.
 * @returns {{agents: object[], joints: object[], front: string, summary: object, notes: string[]}}
 */
export function inspect(network, frontMan) {
  if (!network || !Array.isArray(network.tools)) {
    throw new Error("This is not an agent network: it has no “tools” list.");
  }
  const notes = [];
  // An entry with instructions thinks. Anything else (toolbox, class) is an instrument.
  const entries = network.tools.filter((t) => t && typeof t.name === "string");
  const agents = new Map(entries.filter((t) => t.instructions && !t.toolbox && !t.class).map((t) => [t.name, t]));
  if (!agents.size) throw new Error("This network has no agents with instructions, so there is nothing to inspect.");
  // The largest public network found had 8 agents. Past this size, checking every route
  // could freeze the page, so a hostile or broken file is refused instead.
  const links = [...agents.values()].reduce((n, t) => n + (Array.isArray(t.tools) ? t.tools.length : 0), 0);
  if (agents.size > 60 || links > 600) throw new Error(`This network has ${agents.size} agents and ${links} links, which is more than Stackup can draw. The limit is 60 agents and 600 links.`);
  const front = agents.has(frontMan) ? frontMan : [...agents.keys()][0];
  if (frontMan && front !== frontMan) notes.push(`The manifest names “${frontMan}” as the front agent, but the network has no such agent. Used “${front}”.`);

  const info = new Map();
  for (const [name, t] of agents) {
    const refs = (t.tools || []).flatMap((r) => sortRef(r, agents));
    info.set(name, {
      name,
      description: t.function?.description || "",
      instructions: expand(t.instructions, network),
      children: [...new Set(refs.filter((r) => r.kind === "agent" && r.id !== name).map((r) => r.id))],
      peers: refs.filter((r) => r.kind === "peer"),
      instruments: refs.filter((r) => r.kind === "instrument"),
    });
  }

  // Keep the agents the front agent can reach.
  const depth = new Map([[front, 0]]);
  for (const queue = [front]; queue.length;) {
    const at = queue.shift();
    for (const c of info.get(at).children) if (!depth.has(c)) { depth.set(c, depth.get(at) + 1); queue.push(c); }
  }
  const unused = [...info.keys()].filter((n) => !depth.has(n));
  if (unused.length) notes.push(`Nothing calls ${unused.join(", ")}, so ${unused.length > 1 ? "they are" : "it is"} left out.`);

  const parentsOf = (name) => [...depth.keys()].filter((p) => info.get(p).children.includes(name));
  const reading = (name, seen = new Set()) => {
    if (seen.has(name)) return new Set();
    seen.add(name);
    const out = new Set(info.get(name).instruments.map((i) => i.id));
    for (const c of info.get(name).children) for (const id of reading(c, seen)) out.add(id);
    return out;
  };
  // Every answer from `start` passes these agents on its way to the visitor.
  const mustPass = (start) => {
    const reaches = (from, blocked) => {
      if (from === blocked) return false;
      const seen = new Set([from]);
      for (const queue = [from]; queue.length;) {
        const at = queue.shift();
        if (at === front) return true;
        for (const p of parentsOf(at)) if (p !== blocked && !seen.has(p)) { seen.add(p); queue.push(p); }
      }
      return false;
    };
    return [...depth.keys()].filter((x) => x === start || x === front || !reaches(start, x))
      .sort((a, b) => depth.get(b) - depth.get(a));
  };

  const joints = [];
  const addJoint = (parent, child, peer) => {
    const below = peer ? new Set() : reading(child);
    const route = mustPass(parent);
    let checker = null, shared = [];
    for (const x of route) {
      shared = sharedInstruments(info.get(x).instruments.filter((i) => canReadBack(i.label)).map((i) => i.id), below);
      if (shared.length) { checker = x; break; }
    }
    const source = peer ? peer.id : child;
    const quoteFrom = (agent, find) => {
      const quote = find(info.get(agent).instructions, source, agent === checker ? shared : []);
      return quote ? { agent, quote } : null;
    };
    // A check only holds when the agent told to check is the one that can.
    const told = checker ? quoteFrom(checker, checkSentence)
      : route.map((x) => quoteFrom(x, checkSentence)).find(Boolean) || null;
    const labelled = checker ? null : quoteFrom(parent, labelSentence);
    const verdict = checker ? (told ? "held" : "loose") : labelled ? "labelled" : told ? "paper" : "open";
    joints.push({
      id: `J${joints.length + 1}`, parent, child: peer ? peer.id : child, childLabel: peer ? peer.label : child,
      kind: peer ? "peer" : "agent", verdict, route, checker,
      shared: shared.map((id) => info.get(checker).instruments.find((i) => i.id === id)?.label || id),
      told: told || labelled, grounded: peer ? null : below.size > 0, below: [...below],
    });
  };
  for (const name of [...depth.keys()]) {
    for (const c of info.get(name).children) addJoint(name, c, null);
    for (const p of info.get(name).peers) addJoint(name, null, p);
  }

  const count = (v) => joints.filter((j) => j.verdict === v).length;
  return {
    front,
    agents: [...depth.keys()].map((n) => ({ ...info.get(n), depth: depth.get(n), front: n === front })),
    joints, notes,
    summary: { agents: depth.size, joints: joints.length, held: count("held"), loose: count("loose"), labelled: count("labelled"), paper: count("paper"), open: count("open"),
      ungrounded: joints.filter((j) => j.grounded === false).length },
  };
}

/** The sentence a redline adds to the receiving agent. */
export function redlineRule(joint, tools) {
  const who = joint.childLabel;
  return tools.length
    ? `Before you pass on a number, name, date or yes/no from ${who}, re-read it yourself with ${tools.join(" or ")} and compare the two values. If they differ, give both, say which one you read yourself, and do not calculate with the other.`
    : `You cannot re-read what ${who} tells you. Say “reported by ${who}, not checked” next to every number, name, date or yes/no you pass on from it.`;
}

/**
 * Redline one joint: give the receiving agent the instrument the answer came from, and
 * the instruction to use it. Returns a new network and leaves the one passed in alone.
 */
export function redline(network, report, jointId) {
  const joint = report.joints.find((j) => j.id === jointId);
  if (!joint) throw new Error(`There is no joint ${jointId}.`);
  const next = structuredClone(network);
  const agent = next.tools.find((t) => t.name === joint.parent);
  const own = new Set((agent.tools || []).filter((t) => typeof t === "string"));
  const added = [];
  // Copy the instrument references exactly as the agents below list them.
  const reach = [];
  for (const queue = [joint.child], seen = new Set(); queue.length;) {
    const at = queue.shift();
    if (seen.has(at)) continue;
    seen.add(at);
    const entry = network.tools.find((t) => t.name === at);
    for (const ref of entry?.tools || []) {
      const isAgent = typeof ref === "string" && network.tools.some((t) => t.name === ref && t.instructions);
      if (isAgent) queue.push(ref);
      else if (typeof ref !== "string" || !/^(https?:|\/)/i.test(ref)) reach.push(ref);
    }
  }
  const names = [];
  for (const ref of reach) {
    const label = typeof ref === "string" ? ref : (Array.isArray(ref.tools) && ref.tools.join(", ")) || ref.url;
    names.push(label);
    const has = typeof ref === "string" ? own.has(ref) : (agent.tools || []).some((t) => JSON.stringify(t) === JSON.stringify(ref));
    if (!has) { agent.tools = [...(agent.tools || []), structuredClone(ref)]; if (typeof ref === "string") own.add(ref); added.push(label); }
  }
  const rule = redlineRule(joint, [...new Set(names)]);
  if (!String(agent.instructions).includes(rule)) agent.instructions = `${String(agent.instructions).trimEnd()}\n${rule}\n`;
  return { network: next, agent: joint.parent, added, rule, reread: names.length > 0 };
}
