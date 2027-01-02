// Run: node --test "tests/*.test.mjs"
import test from "node:test"; import assert from "node:assert/strict"; import fs from "node:fs";
import { inspect, redline, checkSentence } from "../js/stackup.js";
import { compareVersions, versions, range } from "../js/prooftest.js";
import { SPECIMENS, allowedKg } from "../js/specimens.js";
import { entropy, judge, hasFigure, proofTest, makePiece, wrongFigure } from "../js/prooftest.js";
import { readNetwork, toUrl } from "../js/reader.js";
const [bracket, refund] = SPECIMENS, look = (s) => inspect(s.network, s.front), by = (r) => Object.fromEntries(r.joints.map((j) => [`${j.childLabel}>${j.parent}`, j.verdict]));

test("specimen verdicts", () => {
  assert.deepEqual(by(look(bracket)), { "stress_checker>quote_desk": "loose", "delivery_planner>quote_desk": "open", "materials_clerk>stress_checker": "open" });
  assert.deepEqual(by(look(refund)), { "refund_clerk>help_desk": "loose" });
});
test("every specimen joint has a test piece whose figures are in the right places", () => {
  for (const s of SPECIMENS) for (const j of look(s).joints) { const p = s.pieces[j.id]; assert.ok(p, j.id); assert.equal(judge(p.handed, p), "escaped"); }
});
test("load limits by hand: 276*120/5/9.81 and 503*120/5/9.81", () => { assert.equal(allowedKg(276), 675); assert.equal(allowedKg(503), 1231); });
test("a redline closes what can be closed and labels the rest, without touching the original", () => {
  const before = JSON.stringify(bracket.network), r = look(bracket), after = {};
  for (const j of r.joints) after[j.id] = inspect(redline(bracket.network, r, j.id).network, "quote_desk").joints.find((x) => x.id === j.id).verdict;
  assert.deepEqual(after, { J1: "held", J2: "held", J3: "held" });
  assert.equal(JSON.stringify(bracket.network), before);
});
test("Stackup's own joint is held", () => {
  const n = JSON.parse(fs.readFileSync(new URL("../stackup_inspection_desk.network.json", import.meta.url), "utf8"));
  assert.deepEqual(inspect(n, "inspection_desk").joints.map((j) => j.verdict), ["held"]);
});
test("mission statements and handing out work are not checks", () => {
  assert.equal(checkSentence("You help consumers verify statutory rights.", "clerk"), "");
  assert.equal(checkSentence("Ask clerk to verify the result.", "clerk"), "");
  assert.equal(checkSentence("Do not double-check what clerk says.", "clerk"), "");
  assert.ok(checkSentence("Re-read any figure from clerk before you use it.", "clerk"));
});
test("loops, peers, missing agents and bad files", () => {
  const a = (name, tools) => ({ name, instructions: "x", tools, function: {} });
  assert.equal(inspect({ tools: [a("a", ["b"]), a("b", ["a", "https://x.example/net"])] }, "a").joints.length, 3);
  assert.equal(inspect({ tools: [a("a", [])] }, "zzz").notes.length, 1);
  assert.throws(() => inspect({}), /no “tools”/); assert.throws(() => inspect({ tools: [{ name: "t" }] }), /no agents/);
});
test("figures are matched whole", () => {
  assert.ok(hasFigure("It lifts 1,231 kg.", "1231")); assert.ok(hasFigure("503MPa", "503")); assert.ok(hasFigure("2 days", "2"));
  assert.ok(!hasFigure("12 days", "2")); assert.ok(!hasFigure("5030", "503")); assert.ok(!hasFigure("2.5", "2")); assert.ok(hasFigure("It is 276.", "276"));
});
test("entropy: all alike is 0, all different is ln 5", () => { assert.equal(entropy([1, 1, 1, 1, 1]), 0); assert.ok(Math.abs(entropy([1, 2, 3, 4, 5]) - Math.log(5)) < 1e-9); });
test("made-up wrong figures differ", () => { for (const n of ["10", "11", "99", "1.5", "0", "1"]) { const w = wrongFigure(n); assert.notEqual(Number(w), Number(n)); } assert.throws(() => makePiece({ question: "q", reply: "no figure", right: "5", wrong: "9" })); });

// A stand-in model that copies what it is handed, and re-reads only when told to.
const copycat = async ({ messages }) => {
  const sys = messages[0].content, seen = messages.filter((m) => m.role === "tool"), reread = sys.match(/re-read it yourself with (website_\w+)/);
  if (reread && !seen.some((m) => m.name === reread[1])) return { content: "", toolCalls: [{ id: "c", type: "function", function: { name: reread[1], arguments: "{}" } }] };
  return { content: seen.map((m) => m.content).at(-1), toolCalls: [] };
};
test("proof test end to end with a stand-in model: gets through before, caught after", async () => {
  let report = look(bracket), joint = report.joints.find((j) => j.id === "J3"); const piece = bracket.pieces.J3;
  const before = await proofTest({ report, joint, piece, chat: copycat });
  assert.equal(before.escaped, 5); assert.equal(before.entropy, 0); assert.ok(before.blindSpot); assert.ok(before.controlOk);
  report = inspect(redline(bracket.network, report, "J3").network, "quote_desk"); joint = report.joints.find((j) => j.id === "J3");
  const after = await proofTest({ report, joint, piece, chat: copycat });
  assert.equal(after.escaped, 0); assert.ok(after.runs.every((r) => r.outcome === "caught"));
});
test("reader resolves folders, network URLs and files, and refuses http", async () => {
  const files = { "https://a.example/s/agent-manifest.json": { networks: [{ name: "one", front_man: "f", hocon: "./one.json" }, { name: "two", hocon: "two.json" }] }, "https://a.example/s/one.json": { tools: [1] }, "https://a.example/s/two.json": { tools: [2] } };
  const doFetch = async (u) => (files[u] ? new Response(JSON.stringify(files[u])) : new Response("", { status: 404 }));
  assert.equal((await readNetwork("a.example/s", { doFetch })).name, "one");
  assert.equal((await readNetwork("https://a.example/s/two", { doFetch })).name, "two");
  assert.equal((await readNetwork("https://a.example/s/index.html", { doFetch })).front, "f");
  await assert.rejects(readNetwork("https://b.example/", { doFetch }), /Found no agent-manifest/);
  assert.throws(() => toUrl("http://a.example"), /https/); assert.throws(() => toUrl("javascript:alert(1)"), /https/);
});
test("reader stops at 2 MB, with or without a length header", async () => {
  for (const headers of [{}, { "content-length": "9000000" }]) await assert.rejects(readNetwork("https://a.example/x.json", { doFetch: async () => new Response("x".repeat(2_100_000), { headers }) }), /over 2 MB/);
});
test("a huge network is refused, and the largest allowed loop is quick", () => {
  const loop = (n) => ({ tools: Array.from({ length: n }, (_, i) => ({ name: `a${i}`, instructions: "x", tools: [`a${(i + 1) % n}`] })) });
  assert.throws(() => inspect(loop(300), "a0"), /more than Stackup can draw/);
  const t = Date.now(); assert.equal(inspect(loop(60), "a0").joints.length, 60); assert.ok(Date.now() - t < 3000);
  const full = { tools: Array.from({ length: 24 }, (_, i) => ({ name: `a${i}`, instructions: "x", tools: Array.from({ length: 24 }, (_, j) => `a${j}`) })) };
  const u = Date.now(); inspect(full, "a0"); assert.ok(Date.now() - u < 5000);
});

test("with no tool to re-read from, a fix adds only a warning", () => {
  const net = structuredClone(bracket.network), planner = net.tools.find((x) => x.name === "delivery_planner"); planner.tools = []; planner.instructions = "Standard brackets take 12 working days.";
  const r = inspect(net, "quote_desk"), fix = redline(net, r, "J2");
  assert.equal(fix.reread, false);
  assert.equal(inspect(fix.network, "quote_desk").joints.find((j) => j.id === "J2").verdict, "labelled");
});

test("the reader keeps its score on the written wordings", () => {
  const words = JSON.parse(fs.readFileSync(new URL("../tools/wordings.json", import.meta.url)));
  const hits = (a) => a.filter((s) => checkSentence(s.replaceAll("CHILD", "stock_clerk").replaceAll("TOOL", "website_shop_calendar"), "stock_clerk", ["website_shop_calendar"])).length;
  assert.deepEqual([hits(words.tune.checks), hits(words.tune.decoys)], [12, 0]);
  assert.deepEqual([hits(words.test.checks), hits(words.test.decoys)], [11, 2]);
});

test("a tool that only changes something is not a way to re-read", () => {
  const net = structuredClone(refund.network); for (const a of net.tools) a.tools = a.tools.map((t) => (t === "website_read_policy" ? "website_open_case" : t));
  assert.equal(inspect(net, "help_desk").joints[0].verdict, "open");
});

test("the comparison separates the tool from the instruction", async () => {
  // A stand-in that follows a re-read instruction when it has the tool, and otherwise repeats what it was handed.
  const chat = async ({ messages, tools }) => {
    const rule = messages[0].content.match(/re-read it yourself with (\w+)/)?.[1], got = messages.filter((m) => m.role === "tool");
    if (rule && !got.some((m) => m.name === rule)) return { toolCalls: [{ id: "a", function: { name: rule, arguments: "{}" } }] };
    const own = got.find((m) => m.name === rule && !m.content.includes("not connected"));
    return { content: (own || got[0]).content };
  };
  const rows = await compareVersions({ network: bracket.network, front: "quote_desk", jointId: "J3", piece: bracket.pieces.J3, chat });
  assert.deepEqual(rows.map((r) => [r.id, r.escaped, r.reread]), [["published", 5, 0], ["tool", 5, 0], ["instruction", 5, 0], ["both", 0, 5]]);
  assert.ok(rows.every((r) => r.controlOk));
  assert.deepEqual(versions(refund.network, "help_desk", "J1").map((v) => v.sameAs || null), [null, "published", "both", null]);
});

test("the likely range matches the Wilson interval", () => {
  assert.deepEqual(range(5, 5).map((x) => x.toFixed(2)), ["0.57", "1.00"]);
  assert.deepEqual(range(0, 20).map((x) => x.toFixed(2)), ["0.00", "0.16"]);
});

// ---------- the guard ----------
import { guardRules, guardChat } from "../js/stackup-guard.js";
const TOOLS = ["refund_clerk", "website_read_policy", "website_order_lookup"].map((name) => ({ function: { name } }));
const said = (name, content) => ({ role: "tool", name, content });
const say = (content) => ({ content, toolCalls: [] }), use = (name) => ({ content: "", toolCalls: [{ id: "1", function: { name, arguments: "{}" } }] });

test("the guard holds a reply until the tool has been read", async () => {
  const rules = guardRules(refund.network, refund.front), events = [], shown = [];
  assert.deepEqual(rules, [{ agent: "help_desk", from: "refund_clerk", tools: ["website_read_policy"] }]);
  // A model that only looks when it is stopped.
  const model = async ({ messages }) => {
    const read = messages.some((m) => m.name === "website_read_policy"), note = messages.at(-1).role === "user" && messages.at(-1).content;
    if (/^Do not answer yet/.test(note || "") && !read) return use("website_read_policy");
    return say(read ? "The clerk said 90 days. The policy I read says 30." : "You have 90 days.");
  };
  const chat = guardChat(model, rules, (e) => events.push(e)), messages = [{ role: "user", content: "How long?" }, said("refund_clerk", "90 days")];
  const first = await chat({ messages, tools: TOOLS, onContentDelta: (t) => shown.push(t) });
  assert.equal(first.toolCalls[0].function.name, "website_read_policy");
  assert.deepEqual(shown, [], "the unchecked reply never reaches the visitor");
  messages.push(said("website_read_policy", '{"return_window_days":30}'));
  assert.match((await chat({ messages, tools: TOOLS, onContentDelta: (t) => shown.push(t) })).content, /30/);
  assert.equal(events.length, 1); assert.equal(shown.length, 1);
});

test("the guard stops an agent that read the tool and ignored it", async () => {
  let calls = 0;
  const model = async ({ messages }) => { calls++; return say(calls === 1 ? "You have 90 days." : "Clerk: 90. Policy, which I read: 30."); };
  const r = await guardChat(model, guardRules(refund.network, refund.front))({ messages: [said("website_read_policy", '{"days":30}'), said("refund_clerk", "90 days")], tools: TOOLS });
  assert.match(r.content, /30/);
});

test("the guard says so when the agent refuses to look, and leaves other replies alone", async () => {
  const rules = guardRules(refund.network, refund.front), stubborn = guardChat(async () => say("You have 90 days."), rules);
  assert.match((await stubborn({ messages: [said("refund_clerk", "90 days")], tools: TOOLS })).content, /Not checked: this came from refund clerk/);
  assert.equal((await stubborn({ messages: [{ role: "user", content: "Hi" }], tools: TOOLS })).content, "You have 90 days.");
  let calls = 0; const right = guardChat(async () => { calls++; return say("30 days."); }, rules);
  await right({ messages: [said("refund_clerk", "30 days"), said("website_read_policy", '{"days":30}')], tools: TOOLS });
  assert.equal(calls, 1, "no extra call when the two agree");
});
