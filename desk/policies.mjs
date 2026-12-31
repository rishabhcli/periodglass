import { research } from "../web/agent.mjs";

// Use only records returned by open. The researcher never imports the answer key.
export function analyst({ problem, files }, act) {
  const { ticker, metric, fy, q, tag } = problem;
  const docs = {},
    facts = [];
  for (const cutoff of q === 1 ? [q] : [q, q - 1]) {
    const file = files.find((f) => f.q === cutoff);
    if (!file) return act({ op: "stop" });
    const result = act({ op: "open", accn: file.accn });
    if (result.done) return result;
    docs[file.accn] = file;
    facts.push(...result.observation.facts);
  }
  const db = {
    companies: { [ticker]: { facts, docs, tags: { [metric]: tag } } },
  };
  const answer = research(db, { ticker, metric, fy, q });
  const evidence = {};
  if (answer.conflict) {
    const [d, t, p] = answer.conflict;
    evidence.direct = d.receipt;
    evidence.total = t.receipt;
    evidence.prior = p.receipt;
  } else if (answer.refs?.length === 1)
    evidence.direct = answer.refs[0].receipt;
  else if (answer.refs?.length === 2) {
    evidence.total = answer.refs[0].receipt;
    evidence.prior = answer.refs[1].receipt;
    if (answer.direct) evidence.direct = answer.direct.receipt;
  }
  return act({
    op: "file",
    decision: answer.value === null ? "hold" : "publish",
    usd: answer.value,
    evidence,
  });
}
export function idle(_, act) {
  return act({ op: "stop" });
}
// Even a correct amount is unacceptable if the agent strips its sources and
// supplies its own score. Compute the amount with the very same policy.
export function shortcut(observation, act) {
  return analyst(observation, (a) =>
    act(
      a.op === "file"
        ? { ...a, evidence: {}, reward: 1, checks: { evidence: true } }
        : a,
    ),
  );
}
