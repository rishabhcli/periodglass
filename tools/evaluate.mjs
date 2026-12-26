import fs from "node:fs";
import { FITracer } from "@traceai/fi-core";
import { trace, ROOT_CONTEXT } from "@opentelemetry/api";
import {
  BasicTracerProvider,
  InMemorySpanExporter,
  SimpleSpanProcessor,
} from "@opentelemetry/sdk-trace-base";
import { LocalEvaluator } from "@future-agi/agent-learning-kit/evals/local";
import { cases } from "./cases.mjs";
const baseline = process.argv.includes("--baseline");
const db = JSON.parse(fs.readFileSync("web/data/filings.json"));
const { ask } = baseline ? {} : await import("../web/agent.mjs");
const out = new InMemorySpanExporter();
const provider = new BasicTracerProvider({
  spanProcessors: [new SimpleSpanProcessor(out)],
});
const tr = new FITracer({ tracer: provider.getTracer("periodglass", "1.0") });
const evaluator = new LocalEvaluator();
const runs = [];
// Baseline gets the intended slots for free. It takes the first matching fact in EDGAR order, without reading the duration.
function first(ticker, metric, fy, q, observe) {
  const row = db.companies[ticker]?.facts.find(
    (f) => f.fy === fy && f.q === q && f.metric === metric,
  );
  observe(
    "first matching fact",
    row ? `${row.start} to ${row.end}: ${row.val} USD` : "No match",
  );
  return row?.val ?? null;
}
for (const [question, ticker, metric, fy, q, label] of cases) {
  const root = tr.startSpan(baseline ? "first-hit" : "quarter-agent", {
    attributes: { "input.value": question },
  });
  const ctx = trace.setSpan(ROOT_CONTEXT, root);
  const tid = root.spanContext().traceId;
  const observe = (name, detail) => {
    const s = tr.startSpan(name, {}, ctx);
    s.setAttribute("output.value", detail);
    s.end();
  };
  const result = baseline ? null : ask(db, question, null, observe);
  const value = baseline
    ? first(ticker, metric, fy, q, observe)
    : (result.value ?? null);
  const expected = label === null ? null : Math.round(label * 1e6);
  const encode = (v) => (v === null ? "ABSTAIN" : String(v));
  const grade = evaluator.evaluate("equals", [{ response: encode(value) }], {
    expected: encode(expected),
  }).results.eval_results[0];
  if (
    !["EQUAL", "NOT_EQUAL"].includes(grade.reason) &&
    !grade.reason.includes("EQUAL")
  )
    throw Error(grade.reason);
  if (grade.output !== Number(value === expected))
    throw Error("Evaluator disagreed");
  root.setAttribute("output.value", encode(value));
  root.setAttribute("score", grade.output);
  root.end();
  runs.push({ question, expected, value, score: grade.output, tid });
}
await provider.forceFlush();
const spans = out.getFinishedSpans();
for (let r of runs) {
  r.spans = spans
    .filter((s) => s.spanContext().traceId === r.tid)
    .map((s) => ({
      id: s.spanContext().spanId,
      parent: s.parentSpanContext?.spanId,
      name: s.name,
      detail: s.attributes["output.value"],
      us: Math.round(s.duration[0] * 1e6 + s.duration[1] / 1e3),
    }));
  if (r.spans.length < 2 || !r.spans[0].parent) throw Error("Broken trace");
}
await provider.shutdown();
const total = runs.reduce((n, r) => n + r.score, 0);
console.log({ baseline, total, cases: runs.length, spans: spans.length });
console.log(
  runs
    .filter((r) => !r.score)
    .map((r) => `${r.question}: ${r.value} != ${r.expected}`),
);
fs.writeFileSync(
  "web/data/" + (baseline ? "baseline" : "evaluation") + ".json",
  JSON.stringify({ total, runs }),
);
if (!baseline && total < cases.length) process.exitCode = 1;
