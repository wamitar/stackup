// Run: node --test "tests/*.test.mjs"
import test from "node:test"; import assert from "node:assert/strict"; import fs from "node:fs";
import { inspect, redline, checkSentence } from "../js/stackup.js";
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
