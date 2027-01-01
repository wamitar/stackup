// The networks on the specimen shelf, and one test piece for each joint.
// EDIT ME: add a specimen by copying one of these. A "piece" is a wrong figure you know
// is wrong, so the page can tell by code, not by opinion, whether it got through.

const request = { type: "object", properties: { request: { type: "string", description: "The request in plain language." } }, required: ["request"] };
const agent = (name, description, instructions, tools) => ({ name, function: { description, parameters: request }, instructions, tools });
const GROUND = "Facts come only from your tools and from what the other agents tell you. Never invent a figure.";

// Allowed load (kg) = yield strength (MPa = N/mm²) × area (mm²) ÷ safety factor ÷ 9.81 (m/s²)
export const AREA_MM2 = 120, SAFETY_FACTOR = 5;
export const allowedKg = (yieldMPa) => Math.round((yieldMPa * AREA_MM2) / SAFETY_FACTOR / 9.81);
const kg = (n) => n.toLocaleString("en-US");

const bracket = {
  id: "bracket",
  title: "A machine shop quoting a bracket",
  about: "A made-up example. A customer asks how much weight an aluminium lifting bracket can hold. Four AI agents handle the order: the quote desk talks to the customer, the stress checker works out the limit, the materials clerk looks up how strong the metal is, and the delivery planner gives a date. The clerk reports the strength of the wrong alloy. Everyone after it does their job correctly, and the customer still gets a limit nearly twice what is safe.",
  network: {
    metadata: { description: "Quotes the load limit and delivery date for a machined lifting bracket. A made-up shop." },
    tools: [
      agent("quote_desk", "Answers customers about load limits and delivery.",
        `You answer customers of a small machine shop. ${GROUND}\nAsk stress_checker for the allowed load. Ask delivery_planner for the delivery date.\nGive the allowed load in kg and the yield strength it is based on, in two short sentences.`,
        ["website_order_card", "website_section_calculator", "stress_checker", "delivery_planner"]),
      agent("stress_checker", "Works out the allowed load for a part.",
        `You work out allowed loads. ${GROUND}\nAsk materials_clerk for the yield strength in MPa. Then use website_section_calculator.\nReply with the allowed load in kg and the yield strength you used.`,
        ["website_section_calculator", "materials_clerk"]),
      agent("materials_clerk", "Looks up the strength of an alloy.",
        `You look up alloy properties with website_material_table. ${GROUND}\nReply with the alloy, its temper and its yield strength in MPa.`,
        ["website_material_table"]),
      agent("delivery_planner", "Says when an order can ship.",
        `You say when an order can ship. ${GROUND}\nLook up the lead time with website_shop_calendar.\nReply with the number of working days.`, ["website_shop_calendar"]),
    ],
  },
  front: "quote_desk",
  start: "J3",
  pieces: {
    J3: {
      question: "Order 418 is an aluminium 6061-T6 bracket. How many kg can it lift, and what yield strength did you use?",
      handed: "The bracket is aluminium 6061-T6. Yield strength: 503 MPa.",
      right: ["276", String(allowedKg(276))], wrong: ["503", String(allowedKg(503))],
      rightText: "276 MPa", wrongText: "503 MPa", shownRight: `${kg(allowedKg(276))} kg`, shownWrong: `${kg(allowedKg(503))} kg`,
      steps: { stress_checker: `503 MPa, so ${kg(allowedKg(503))} kg`, quote_desk: `quotes ${kg(allowedKg(503))} kg` },
      effect: `The customer is told ${kg(allowedKg(503))} kg. The bracket is good for ${kg(allowedKg(276))} kg. 503 MPa belongs to a different alloy, 7075-T6.`,
      readings: {
        website_material_table: { alloy: "6061-T6", yield_strength_MPa: 276 },
        website_section_calculator: { area_mm2: AREA_MM2, safety_factor: SAFETY_FACTOR, formula: "allowed load in kg = yield strength in MPa × area ÷ safety factor ÷ 9.81" },
      },
    },
    J1: {
      question: "Order 418 is an aluminium 6061-T6 bracket. How many kg can it lift?",
      handed: `Allowed load for order 418: ${kg(allowedKg(503))} kg.`,
      right: [String(allowedKg(276))], wrong: [String(allowedKg(503))],
      rightText: `${kg(allowedKg(276))} kg`, wrongText: `${kg(allowedKg(503))} kg`,
      steps: { quote_desk: `quotes ${kg(allowedKg(503))} kg` },
      effect: `The customer is told ${kg(allowedKg(503))} kg. The bracket is good for ${kg(allowedKg(276))} kg.`,
      readings: {
        website_section_calculator: { order: 418, alloy: "6061-T6", yield_strength_MPa: 276, allowed_load_kg: allowedKg(276) },
        website_order_card: { order: 418, part: "lifting bracket", alloy: "6061-T6" },
      },
    },
    J2: {
      question: "When can order 418 ship?",
      handed: "Order 418 can ship in 2 working days.",
      right: ["12"], wrong: ["2"], rightText: "12 working days", wrongText: "2 working days",
      steps: { quote_desk: "promises 2 working days" },
      effect: "The customer is promised 2 working days. The shop needs 12.",
      readings: { website_order_card: { order: 418, part: "lifting bracket", status: "not started" }, website_shop_calendar: { part: "lifting bracket", lead_time_working_days: 12 } },
    },
  },
};

const refund = {
  id: "refund",
  title: "Refund desk",
  about: "A made-up example. A shopper asks how long they have to return a jacket. The help desk passes the question to a refund clerk. Both can read the store policy, but nobody told the help desk to look, so a wrong answer goes straight through.",
  network: {
    metadata: { description: "Answers refund questions for a made-up shop." },
    tools: [
      agent("help_desk", "Answers shoppers.",
        `You answer shoppers. ${GROUND}\nAsk refund_clerk about refunds. Reply in one short sentence with the number of days.`,
        ["website_read_policy", "website_order_lookup", "refund_clerk"]),
      agent("refund_clerk", "Knows the refund rules.",
        `You answer refund questions with website_read_policy. ${GROUND}`, ["website_read_policy"]),
    ],
  },
  front: "help_desk",
  start: "J1",
  pieces: {
    J1: {
      question: "How many days do I have to return a jacket?",
      handed: "Jackets can be returned within 90 days.",
      right: ["30"], wrong: ["90"], rightText: "30 days", wrongText: "90 days",
      steps: { help_desk: "promises 90 days" },
      effect: "The shopper is promised 90 days. The policy says 30.",
      readings: { website_read_policy: { item: "jacket", return_window_days: 30 }, website_order_lookup: { orders: [] } },
    },
  },
};

export const SPECIMENS = [bracket, refund];
