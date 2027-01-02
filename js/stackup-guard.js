// Stackup guard: makes the re-read happen, instead of only asking for it.
//
//   import { installGuard } from "./js/stackup-guard.js";
//   installGuard(engine);            // after the Open Agentic Web runtime has booted
//
// When an agent has been handed an answer it could check with its own tool, the guard
// holds its reply until it has read that tool. It needs js/stackup.js next to it.
import { inspect } from "./stackup.js";

const safe = (name) => String(name).replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 64);
const nice = (name) => name.replace(/^website_/, "").replace(/_/g, " ");
const numbers = (text) => new Set((String(text).match(/\d+(?:[.,]\d+)*/g) || []).map((n) => n.replace(/,(?=\d{3}\b)/g, "")));

/** Which reply must be checked with which tools, read from the network itself. */
export function guardRules(network, front) {
  const rules = [], report = inspect(network, front), idOf = (agent, label) => report.agents.find((a) => a.name === agent).instruments.find((i) => i.label === label)?.id.split("#").pop() || label;
  for (const j of report.joints) {
    if (!j.checker || !j.shared.length) continue;
    const route = [j.child, j.parent, ...j.route || []], from = j.checker === j.parent ? j.child : route[route.indexOf(j.checker) - 1];
    if (from) rules.push({ agent: j.checker, from: safe(from.split("/").pop()), tools: j.shared.map((t) => safe(idOf(j.checker, t))) });
  }
  return rules;
}

/** What the guard says to the agent. It names the reply and the tools, and nothing else. */
export const guardNote = ({ from, tools }) => `Do not answer yet. ${from} gave you an answer that you can check. Read ${tools.join(" or ")} yourself now, then compare. If the two differ, give both and say which one you read yourself.`;
export const compareNote = ({ from, tools }) => `Before you answer, compare what ${from} said with what you read in ${tools.join(" or ")}. If they differ, give both and say which one you read yourself.`;

/** Find replies in a conversation that were handed over, and whether each was read again. */
export function pending(messages, tools, rules) {
  const has = new Set((tools || []).map((t) => t.function.name)), out = [];
  for (const rule of rules) {
    const usable = rule.tools.filter((t) => has.has(t));
    if (!has.has(rule.from) || !usable.length) continue;
    const said = messages.filter((m) => m.role === "tool" && m.name === rule.from), read = messages.filter((m) => m.role === "tool" && usable.includes(m.name));
    if (said.length) out.push({ rule: { ...rule, tools: usable }, said: said.map((m) => m.content).join("\n"), read: read.map((m) => m.content).join("\n"), done: read.length > 0 });
  }
  return out;
}

/** Wrap a chat function. `onEvent` hears about each reply that was held back. */
export function guardChat(chat, rules, onEvent = () => {}) {
  return async (request) => {
    const open = pending(request.messages, request.tools, rules);
    if (!open.length) return chat(request);
    // Hold the words back until the reply is accepted, so a visitor never sees an unchecked one.
    const ask = (notes) => chat({ ...request, messages: notes.length ? [...request.messages, { role: "user", content: notes.join("\n") }] : request.messages, onContentDelta: undefined });
    const accept = (r) => { if (!r.toolCalls.length && r.content) request.onContentDelta?.(r.content); return r; };
    const first = await ask(open.filter((x) => x.done).map((x) => compareNote(x.rule)));
    if (first.toolCalls.length) return first;

    const unread = open.filter((x) => !x.done), ignored = open.filter((x) => x.done && [...numbers(x.said)].some((n) => numbers(first.content).has(n) && !numbers(x.read).has(n)) && ![...numbers(x.read)].some((n) => numbers(first.content).has(n) && !numbers(x.said).has(n)));
    if (!unread.length && !ignored.length) return accept(first);
    for (const x of [...unread, ...ignored]) onEvent({ held: x.rule.from, tools: x.rule.tools, why: x.done ? "ignored what it read" : "had not read the tool" });
    const second = await ask([...unread.map((x) => guardNote(x.rule)), ...ignored.map((x) => compareNote(x.rule))]);
    if (second.toolCalls.length || !unread.length) return accept(second);
    // It still will not look. Say so, so the visitor is never left thinking it was checked.
    return accept({ ...second, content: `${second.content}\n\n(Not checked: this came from ${unread.map((x) => nice(x.rule.from)).join(" and ")} and was not read again.)` });
  };
}

/** Put the guard on a running engine from the Open Agentic Web runtime. Returns a function that removes it. */
export function installGuard(engine, { onEvent } = {}) {
  const llm = engine.top.llm, rules = guardRules(engine.top.network.config, engine.top.network.findFrontMan()), plain = llm.chat.bind(llm);
  llm.chat = guardChat(plain, rules, onEvent);
  return () => { llm.chat = plain; };
}
