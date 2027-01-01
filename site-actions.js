// The page's operations, offered to the assistant as website_* tools.
// Each one calls the same method on Stackup.page that the page's own buttons call.
import { Stackup } from "./js/app.js";
import { SPECIMENS } from "./js/specimens.js";
import { method } from "./js/method.js";
import { inspectForCaller } from "./bridge/bridge-actions.js";

const none = { type: "object", properties: {}, additionalProperties: false };
const joint = { type: "object", additionalProperties: false, required: ["joint"], properties: { joint: { type: "string", minLength: 2, maxLength: 5, description: "A joint number from website_get_sheet, such as J3." } } };

export function registerActions(actions) {
  const add = (name, effect, description, inputSchema, execute) => actions.register({ name, effect, description, inputSchema, execute });
  const page = () => Stackup.page;
  add("get_sheet", "read", "Read the network on the page: its agents, every joint with its verdict, the selected joint and any redlines. Call it before answering about the network, and again in each turn.", none, () => page().state());
  add("get_joint", "read", "Read one joint: its verdict, the reason, who could re-read the answer and which agents it passes on the way to the visitor. Changes nothing.", joint, ({ joint: id }) => page().joint(id));
  add("get_method", "read", "Read how verdicts are decided, their limits, the research behind them and the survey of public networks.", none, method);
  add("open_specimen", "write", "Put one of the made-up specimen networks on the sheet when the visitor asks for an example. Replaces the network shown.", { type: "object", additionalProperties: false, required: ["specimen"], properties: { specimen: { type: "string", enum: SPECIMENS.map((s) => s.id), description: "bracket: four agents quoting a load limit. refund: two agents that share a tool." } } }, ({ specimen }) => page().openSpecimen(specimen));
  add("show_wrong_figure", "write", "Draw on the page where a wrong figure from this joint would travel. A worst case read from the structure: no model runs.", joint, ({ joint: id }) => page().sendWrongFigure(id));
  add("redline_joint", "write", "Mark up the network on the page so the receiving agent can re-read this joint's answer and is told to, or must say it was not checked. Changes only the copy on the page. The visitor can undo it.", joint, ({ joint: id }) => page().redlineJoint(id));
  add("reset_redlines", "write", "Remove every redline and go back to the network as it was published.", none, () => page().reset());
  add("load_network", "irreversible", "Read another site's public agent files and put its network on the sheet. Contacts that site, so the browser asks the visitor first.", { type: "object", additionalProperties: false, required: ["address"], properties: { address: { type: "string", minLength: 4, maxLength: 400, description: "The https address the visitor gave: a site, a network URL or a .network.json file." } } },
    async ({ address }) => { try { return await page().openAddress(address); } catch (e) { return { ok: false, field: "address", reason: e.message }; } });
  add("run_proof_test", "irreversible", "Run this joint's published instructions on the visitor's own model with a known wrong figure, and report how often it gets through. Uses their key, so the browser asks first. Can take a minute.", joint, ({ joint: id }) => page().runProof(id));
  add("inspect_my_site", "read", "For other agentic sites that call Stackup: inspects the calling site's own published network. On this page it inspects Stackup itself.", none, () => inspectForCaller(new URL("./", import.meta.url).href));
}
