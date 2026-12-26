import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { ask, research, metrics, sourceURL, days } from "../web/agent.mjs";
import { cases } from "../tools/cases.mjs";
const db = JSON.parse(fs.readFileSync("web/data/filings.json"));
const plan = { ticker: "AAPL", metric: "cfo", fy: 2026, q: 2 };
for (const [question, ticker, metric, fy, q, label] of cases)
  test(question, () => {
    const a = ask(db, question);
    assert.equal(a.value, label === null ? null : Math.round(label * 1e6));
    if (label !== null)
      assert.deepEqual(
        [a.plan.ticker, a.plan.metric, a.plan.fy, a.plan.q],
        [ticker, metric, fy, q],
      );
    else assert.ok(a.reason);
  });
test("every possible card: date, amount, provenance, or explicit abstention", () => {
  let count = 0,
    clear = 0,
    conflicts = 0;
  for (const [ticker, c] of Object.entries(db.companies))
    for (const metric of Object.keys(metrics))
      for (let fy = 2023; fy <= 2026; fy++)
        for (let q = 1; q <= 4; q++) {
          const a = research(db, { ticker, metric, fy, q });
          count++;
          if (a.value === null) {
            assert.ok(a.reason);
            if (a.reason.includes("disagrees")) {
              assert.equal(a.conflict.length, 3);
              conflicts++;
            }
            continue;
          }
          clear++;
          assert.ok(days(a.start, a.end) >= 79 && days(a.start, a.end) <= 103);
          let sum = 0;
          for (const f of a.refs) {
            assert.ok(
              c.facts.some(
                (r) =>
                  r.accn === f.accn &&
                  r.metric === f.metric &&
                  r.start === f.start &&
                  r.end === f.end &&
                  r.val === f.val &&
                  r.fy === fy,
              ),
            );
            assert.ok(c.docs[f.accn].filed <= db.cutoff);
            assert.match(
              sourceURL(c, f),
              /^https:\/\/www.sec.gov\/Archives\/edgar\/data\/\d+\/\d{18}\/[\w.-]+\.html?$/,
            );
            sum += f.val * f.sign;
          }
          assert.equal(sum, a.value);
          if (a.direct) assert.equal(a.direct.val, a.value);
        }
  assert.deepEqual([count, clear, conflicts], [896, 756, 19]);
});
test("SEC evidence agrees term for term with a separate sum across the fiscal year", () => {
  let coverage = 0;
  for (const [ticker, c] of Object.entries(db.companies))
    for (const metric of Object.keys(db.concepts))
      for (let fy = 2023; fy <= 2026; fy++) {
        const annual = c.facts.find(
          (f) =>
            f.fy === fy &&
            f.q === 4 &&
            f.metric === metric &&
            days(f.start, f.end) > 350,
        );
        if (!annual) continue;
        const result = [1, 2, 3, 4].map((q) =>
          research(db, { ticker, metric, fy, q }),
        );
        if (result.some((r) => r.value === null)) continue;
        assert.equal(
          result.reduce((s, r) => s + r.value, 0),
          annual.val,
        );
        coverage++;
      }
  assert.ok(coverage > 90);
  console.log("Complete years reconciled:", coverage);
});
test("same-period Amazon annual rolling value never wins", () => {
  const r = ask(db, "AMZN Q1 2025 CFO");
  assert.equal(r.excluded[0].val, 113903000000);
  assert.equal(r.value, 17015000000);
});
test("stateful follow-ups keep only unspecified fields", () => {
  const a = ask(db, "what about Q3?", plan);
  assert.equal(a.value, 34369000000);
  assert.equal(a.plan.metric, "cfo");
  const b = ask(db, "Microsoft?", a.plan);
  assert.equal(b.plan.ticker, "MSFT");
  assert.equal(b.plan.q, 3);
  assert.equal(ask(db, "And Q4?", null).value, null);
});
test("unknown issuer or unsupported measure never inherits a nearby one", () => {
  for (const s of [
    "AMD Q2 2026 revenue",
    "Apple revenue vs Microsoft",
    "Apple Q1 Q2 2025 capex",
    "profit margin?",
    "Q5",
    "2025 2026",
    "FY 2028",
    "<img src=x>",
    "Apple Q3 2025 stock price",
    "Tesla Q2 gross sales",
    "What about their services revenue?",
    "Alphabet China revenue",
    "Apple Q3 2026 operating income per share",
    "What was operating cash flow and R&D?",
    "revenue in EUR",
    "net income growth",
    "",
  ]) {
    assert.equal(ask(db, s, plan).value, null, s);
  }
});
test("filing-only conflict: no claim, all three source amounts preserved", () => {
  const r = ask(db, "Nvidia net income Q2 2024");
  assert.equal(r.value, null);
  assert.match(r.reason, /disagrees/);
  assert.deepEqual(
    r.conflict.map((f) => f.val),
    [6188000000, 8232000000, 2043000000],
  );
});
test("misaligned fiscal start cannot be subtracted", () => {
  const copy = structuredClone(db);
  copy.companies.AAPL.facts.find(
    (f) => f.fy === 2026 && f.q === 1 && f.metric === "cfo",
  ).start = "2025-09-30";
  assert.equal(research(copy, plan).value, null);
});
test("duplicate conflict, missing source, out-of-range value and gap fail closed", () => {
  for (const state of ["duplicate", "missing", "integer", "gap"]) {
    const copy = structuredClone(db),
      c = copy.companies.AAPL;
    let f = c.facts.find(
      (r) => r.fy === 2026 && r.metric === "cfo" && r.q === 2,
    );
    if (state === "duplicate") c.facts.push({ ...f, val: f.val + 1 });
    if (state === "integer") f.val = 2 ** 54;
    if (state === "missing") delete c.docs[f.accn];
    if (state === "gap") f.start = "2026-01-20";
    assert.equal(research(copy, plan).value, null, state);
  }
});
test("real zero and negative activity remain valid", () => {
  const copy = structuredClone(db);
  const f = copy.companies.AAPL.facts.find(
    (r) => r.fy === 2026 && r.q === 2 && r.metric === "cfo",
  );
  for (const amount of [0, -500000]) {
    f.val = 53925000000 + amount;
    assert.equal(research(copy, plan).value, amount);
  }
});
test("year-specific request with unnamed quarter prompts clarification even with memory", () => {
  assert.equal(ask(db, "Microsoft revenue FY2025", plan).value, null);
  assert.equal(ask(db, "And FY2025?", plan).value, 23952000000);
});
