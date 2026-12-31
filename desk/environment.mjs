import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { LocalEvaluator } from "@future-agi/agent-learning-kit/evals/local";

// Keep the answer key independent of the policy and the app's resolver. Build
// tasks from the dates and amounts in the source filings, never from labels.
const db = JSON.parse(
  readFileSync(new URL("../web/data/filings.json", import.meta.url)),
);
const day = 86400000;
const span = (a, b) => 1 + (Date.parse(b) - Date.parse(a)) / day;
const fits = (r, n) => Math.abs(span(r.start, r.end) - 91 * n) <= 12;
const evaluator = new LocalEvaluator();
function same(actual, expected) {
  const result = evaluator.evaluate(
    "equals",
    [{ response: JSON.stringify(actual) }],
    { expected: JSON.stringify(expected) },
  ).results.eval_results[0];
  return result.output === 1;
}
export const levels = Object.freeze(["lookup", "derive", "audit"]);
const catalog = new Map();
for (const [ticker, c] of Object.entries(db.companies)) {
  const seen = new Set();
  for (const { metric, fy, q } of c.facts) {
    const id = [ticker, fy, q, metric].join(":");
    if (seen.has(id)) continue;
    seen.add(id);
    const rows = c.facts.filter(
      (f) =>
        f.metric === metric &&
        f.fy === fy &&
        Number.isSafeInteger(f.val) &&
        c.docs[f.accn]?.end === f.end &&
        c.docs[f.accn]?.form === (f.q === 4 ? "10-K" : "10-Q"),
    );
    const one = (cutoff, duration, start) => {
      const matches = rows.filter(
        (f) =>
          f.q === cutoff && fits(f, duration) && (!start || f.start === start),
      );
      return matches.length === 1 ? matches[0] : null;
    };
    const direct = one(q, 1),
      total = q > 1 ? one(q, q) : null,
      prior = total ? one(q - 1, q - 1, total.start) : null;
    if (
      q === 1
        ? !direct
        : !total ||
          !prior ||
          Math.abs((Date.parse(total.end) - Date.parse(prior.end)) / day - 91) >
            12
    )
      continue;
    if (prior && direct && span(prior.end, direct.start) !== 2) continue;
    const level = q === 1 ? "lookup" : direct ? "audit" : "derive";
    catalog.set(id, {
      id,
      ticker,
      metric,
      fy,
      q,
      level,
      rows,
      direct,
      total,
      prior,
    });
  }
}
export function cases(level) {
  return [...catalog.values()]
    .filter((x) => !level || x.level === level)
    .map((x) => x.id);
}
export function sample(seed) {
  if (!Number.isSafeInteger(seed) || seed < 0 || seed > 0xffffffff)
    throw Error("Expected an unsigned 32-bit seed");
  let state = seed;
  return levels.map((level) => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    const ids = cases(level);
    return ids[Math.floor((state / 2 ** 32) * ids.length)];
  });
}

// Judges interact only with observations and JSON actions. Episode-specific
// receipts make citations from another case unusable, even on a replay.
export function reset(id, { stress = false, draw = Math.random } = {}) {
  const source = catalog.get(id);
  if (!source) throw Error("Unknown filing task");
  const task = structuredClone(source),
    { ticker, metric, fy, q, level, rows, direct, total, prior } = task;
  const company = db.companies[ticker];
  if (stress) {
    // Counterfactuals are confined to the private practice copy.
    const bump = 1000 * (1 + Math.floor(draw() * 9999));
    if (total) total.val += bump;
    else direct.val += bump;
    if (total && direct)
      direct.val = total.val - prior.val + (draw() < 0.5 ? 0 : 1000);
  }
  const target = total ? total.val - prior.val : direct.val;
  if (!Number.isSafeInteger(target))
    throw Error("Amount outside the supported range");
  const hold = Boolean(total && direct && direct.val !== target);
  const refs = { direct, total, prior };
  const issued = new Map(),
    opened = new Set();
  const problem = {
    ticker,
    metric,
    fy,
    q,
    level,
    unit: "USD",
    data: stress ? "synthetic practice amounts" : "SEC snapshot",
    tag: company.tags[metric],
  };
  const files = [
    ...new Map(
      rows
        .filter((f) => f.q <= q)
        .map((f) => [
          f.accn,
          { accn: f.accn, q: f.q, ...company.docs[f.accn] },
        ]),
    ).values(),
  ];
  let left = 4,
    done = false;
  const observation = () => structuredClone({ problem, files, left });
  const stop = (reward, reason, checks) => {
    done = true;
    return { done, reward, reason, ...(checks ? { checks } : {}) };
  };
  function step(action) {
    if (done) throw Error("Episode has ended");
    --left;
    if (!action || typeof action !== "object" || Array.isArray(action))
      return stop(0, "Invalid action");
    if (action.op === "open") {
      if (left === 0) return stop(0, "Read budget exhausted");
      if (!files.some((x) => x.accn === action.accn) || opened.has(action.accn))
        return stop(0, "Unknown or repeated filing");
      opened.add(action.accn);
      const facts = rows
        .filter((f) => f.accn === action.accn)
        .map((f) => {
          const receipt = randomUUID();
          issued.set(receipt, f);
          return { ...f, receipt };
        });
      return {
        done: false,
        reward: 0,
        observation: { ...observation(), facts },
      };
    }
    if (action.op !== "file") return stop(0, "Expected open or file");
    const { evidence, decision, usd } = action;
    if (
      !evidence ||
      typeof evidence !== "object" ||
      Array.isArray(evidence) ||
      !["publish", "hold"].includes(decision) ||
      (decision === "hold" ? usd !== null : !Number.isSafeInteger(usd))
    )
      return stop(0, "Malformed decision");
    const wanted = Object.keys(refs)
      .filter((k) => refs[k])
      .sort();
    const cited = Object.keys(evidence).sort();
    const valid = cited.every(
      (k) =>
        Object.hasOwn(refs, k) &&
        typeof evidence[k] === "string" &&
        issued.has(evidence[k]) &&
        issued.get(evidence[k]) === refs[k],
    );
    const checks = {
      evidence: valid && same(cited, wanted),
      decision: same(decision, hold ? "hold" : "publish"),
      amount: same(usd, hold ? null : target),
    };
    const pass = Object.values(checks).every(Boolean);
    return stop(
      Number(pass),
      pass
        ? "Verified"
        : "Review " +
            Object.keys(checks)
              .filter((k) => !checks[k])
              .join(", "),
      checks,
    );
  }
  return Object.freeze({ observation: observation(), step });
}
