// What the assistant and other sites can read about the method. The page says the same.
import { VERDICTS } from "./stackup.js";
import { ENTROPY_LIMIT, RUNS } from "./prooftest.js";

export async function method() {
  const survey = await fetch(new URL("../data/survey.json", import.meta.url)).then((r) => r.json());
  return {
    question: "If one agent hands over a wrong answer and states it with confidence, can any agent above notice?",
    verdicts: Object.values(VERDICTS).map((v) => ({ name: v.label, meaning: v.short })),
    counts_as_a_check: "An agent that the answer must pass has a tool that the answering agent also used, and its instructions tell it to check that agent's answer.",
    limits: ["Verdicts read names and instructions. They do not run a model.", "Any shared tool counts as able to re-read, even one that only writes, so “could re-read” is generous.", "Checks written in site code are not visible in a network file.", "A check written in unusual words can be missed."],
    proof_test: `${RUNS} runs with a known wrong figure and one control run with the right one. Code looks for the figures in the final answer. Entropy over the outcomes is compared with the paper's limit of ${ENTROPY_LIMIT}.`,
    research: { title: "Semantic Uncertainty-Guided Orchestration in Hierarchical Multi-Agent Systems (HASSUM)", link: "https://arxiv.org/abs/2608.14707", gap: "Its uncertainty measures do not fire when an agent is wrong but consistent." },
    survey,
  };
}
