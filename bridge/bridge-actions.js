// What other agentic sites get when they call Stackup: two reads, run in a hidden frame here.
import { inspect, VERDICTS } from "../js/stackup.js";
import { readNetwork } from "../js/reader.js";
import { method } from "../js/method.js";

const none = { type: "object", properties: {}, additionalProperties: false };

/** Inspect the network a site publishes at its own origin, and say where it is weakest. */
export async function inspectForCaller(origin) {
  try {
    const found = await readNetwork(origin), report = inspect(found.network, found.front);
    return { ok: true, network: found.name, read_from: found.url, summary: report.summary,
      joints: report.joints.slice(0, 40).map((j) => ({ id: j.id, from: j.childLabel, to: j.parent, verdict: VERDICTS[j.verdict].label, meaning: VERDICTS[j.verdict].short })),
      see_it_drawn: new URL("../", import.meta.url).href };
  } catch (e) { return { ok: false, reason: e.message }; }
}

export function registerActions(actions) {
  const share = (name, description, execute) => actions.register({ name, description, effect: "read", availability: "bridge", callerOrigins: ["*"], inputSchema: none, execute });
  // It reads only the origin that is calling, which the visitor is already on. It never
  // fetches an address a model supplies, so it cannot be used to reach a third site unseen.
  share("inspect_my_site", "Inspect the calling site's own published network: each joint between its agents, and whether a confident wrong answer could be noticed there.", (args, context) => inspectForCaller(context.callerOrigin));
  share("get_method", "Read how verdicts are decided, their limits, the research behind them and the survey of public networks.", method);
}
