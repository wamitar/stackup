// What the assistant and other sites can read about the method. The page says the same.
import { VERDICTS } from "./stackup.js";
import { ENTROPY_LIMIT, RUNS } from "./prooftest.js";

export async function method() {
  const read = (f) => fetch(new URL(`../data/${f}`, import.meta.url)).then((r) => r.json());
  const [survey, trial] = await Promise.all([read("survey.json"), read("validation.json")]), hit = (a) => a.filter((x) => x.read_as_check).length;
  return {
    question: "If one agent hands over a wrong answer and states it with confidence, can any agent above notice?",
    verdicts: Object.values(VERDICTS).map((v) => ({ name: v.label, meaning: v.short })),
    counts_as_a_check: "An agent that the answer must pass has a tool that the answering agent also used, and its instructions tell it to check that agent's answer.",
    limits: ["Verdicts read names and instructions. They do not run a model.", "Tools whose names say they change something, such as open_ or book_, do not count as a way to re-read. Others count by name alone, so “could re-read” can still be generous.", "Checks written in site code are not visible in a network file.", "A check written in unusual words can be missed."],
    proof_test: `${RUNS} runs with a known wrong figure and one control run with the right one. Code looks for the figures in the final answer. Entropy over the outcomes is compared with the paper's limit of ${ENTROPY_LIMIT}.`,
    research: { title: "Semantic Uncertainty-Guided Orchestration in Hierarchical Multi-Agent Systems (HASSUM)", link: "https://arxiv.org/abs/2608.14707", gap: "Its uncertainty measures do not fire when an agent is wrong but consistent." },
    comparison: "The same test can run on four versions of a handover: as published, tool only, instruction only, and both. It shows which part of a check does the work. Rates come with a 95% Wilson interval.",
    reader_test: { real_checks_found: `${hit(trial.checks.each)} of ${trial.checks.wordings} unseen wordings`, decoys_mistaken_for_checks: `${hit(trial.decoys.each)} of ${trial.decoys.wordings}`, planted_in: `${trial.handovers} public handovers`, caveat: "The wordings and the reader have the same author." },
    measured: { models: ["Claude Haiku", "Claude Sonnet"], wrong_answers_alone: "As published 15 of 15. With the check 0 of 15. Tool only 5 of 5. Instruction only 5 of 5.", guard: "Five agents that had answered wrongly were sent the guard's message. All five then gave the right figure.", limits: "Three tests in made-up networks, five runs per version, run outside the browser runtime.", every_answer: "data/results.json" },
    ways_to_add_it: ["Add the tool and the instruction to the network file.", "Put js/stackup-guard.js on the page, which holds an answer back until the agent has read the tool.", "Run the GitHub Action wamitar/stackup in the build."],
    survey,
  };
}
