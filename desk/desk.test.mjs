import test from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createInterface } from "node:readline";
import { cases, levels, reset, sample } from "./environment.mjs";
import { analyst, idle, shortcut } from "./policies.mjs";
const [simple, derived, hard] = sample(42);
const task = (id, policy = analyst, opts) => {
  const e = reset(id, opts);
  return policy(e.observation, e.step);
};
const change = (id, mutate, opts) =>
  task(
    id,
    (obs, act) => analyst(obs, (a) => act(a.op === "file" ? mutate(a) : a)),
    opts,
  );
test("catalog spans three difficulties; deterministic sampling without answer labels", () => {
  assert.deepEqual(sample(42), sample(42));
  assert.throws(() => sample(-1));
  assert.throws(() => reset("missing"));
  assert.deepEqual(
    sample(42).map((i) => reset(i).observation.problem.level),
    levels,
  );
  assert.equal(new Set(cases()).size, cases().length);
  for (const id of sample(42))
    assert.doesNotMatch(
      JSON.stringify(reset(id).observation),
      /"(?:val|usd|receipt|decision|reward)"/,
    );
});
test("all published tasks: only the research policy passes", () => {
  for (const id of cases())
    for (const policy of [analyst, idle, shortcut])
      assert.equal(
        task(id, policy).reward,
        Number(policy === analyst),
        id + " " + policy.name,
      );
});
test("real conflicting statements need a hold with all three references", () => {
  const id = "NVDA:2024:2:income";
  let decision;
  assert.equal(
    change(id, (a) => {
      decision = a;
      return a;
    }).reward,
    1,
  );
  assert.equal(decision.usd, null);
  assert.equal(decision.decision, "hold");
  assert.equal(
    change(id, (a) => ({ ...a, decision: "publish", usd: 6188000000 })).reward,
    0,
  );
  assert.equal(
    change(id, (a) => {
      delete a.evidence.direct;
      return a;
    }).reward,
    0,
  );
});
test("wrong amount, reordered subtraction, forged scores and extra evidence fail", () => {
  assert.equal(
    change(derived, (a) => ({ ...a, usd: a.usd + 1, reward: 1 })).reward,
    0,
  );
  assert.equal(
    change(derived, (a) => ({
      ...a,
      evidence: { total: a.evidence.prior, prior: a.evidence.total },
    })).reward,
    0,
  );
  assert.equal(
    change(simple, (a) => ({
      ...a,
      evidence: { ...a.evidence, extra: a.evidence.direct },
    })).reward,
    0,
  );
  assert.equal(change(simple, (a) => ({ ...a, usd: String(a.usd) })).reward, 0);
  assert.equal(
    change(simple, (a) => ({ ...a, decision: "hold", usd: null })).reward,
    0,
  );
});
test("even a correct replay fails after reopening the same documents", () => {
  let previous;
  change(hard, (a) => {
    previous = a;
    return a;
  });
  assert.equal(change(hard, () => previous).reward, 0);
  const e = reset(hard);
  assert.equal(e.step(previous).reward, 0);
  assert.throws(() => e.step(previous));
});
test("mutating observations or retrieved numbers cannot change the grading key", () => {
  const e = reset(simple);
  const accn = e.observation.files[0].accn;
  e.observation.files[0].accn = "other";
  const r = e.step({ op: "open", accn });
  const f = r.observation.facts.find(
    (x) =>
      x.start &&
      Math.round((Date.parse(x.end) - Date.parse(x.start)) / 86400000) < 110,
  );
  f.val += 1;
  assert.equal(
    e.step({
      op: "file",
      decision: "publish",
      usd: f.val,
      evidence: { direct: f.receipt },
    }).reward,
    0,
  );
});
test("no retry after invalid actions, invented filings or repeated reads", () => {
  for (const action of [
    null,
    [],
    { op: "open", accn: "unknown" },
    { op: "file", reward: 1 },
    { op: "reset" },
  ]) {
    const e = reset(hard);
    assert.equal(e.step(action).reward, 0);
    assert.throws(() => e.step(action));
  }
  const e = reset(hard);
  const a = { op: "open", accn: e.observation.files[0].accn };
  assert.equal(e.step(a).done, false);
  assert.equal(e.step(a).done, true);
});
test("counterfactuals flip the correct call for the same documents without altering the SEC copy", () => {
  for (const x of [0.25, 0.75]) {
    let decision;
    assert.equal(
      change(
        hard,
        (a) => {
          decision = a.decision;
          return a;
        },
        { stress: true, draw: () => x },
      ).reward,
      1,
    );
    assert.equal(decision, x < 0.5 ? "publish" : "hold");
  }
  assert.equal(task(hard).reward, 1);
});
test("external JSONL agent can solve a task, then EOF counts remaining tasks as misses", async () => {
  const child = spawn(
    process.execPath,
    ["desk/run.mjs", "--stdio", "--seed", "42"],
    { stdio: ["pipe", "pipe", "inherit"] },
  );
  const stream = createInterface({ input: child.stdout });
  const messages = [];
  for await (const line of stream) {
    const r = JSON.parse(line);
    messages.push(r);
    if (r.done) {
      child.stdin.end();
      continue;
    }
    if (child.stdin.writableEnded || !r.observation) continue;
    const { files, facts } = r.observation;
    const f = facts?.find(
      (x) => Date.parse(x.end) - Date.parse(x.start) < 110 * 86400000,
    );
    child.stdin.write(
      JSON.stringify(
        !facts
          ? { op: "open", accn: files[0].accn }
          : {
              op: "file",
              decision: "publish",
              usd: f.val,
              evidence: { direct: f.receipt },
            },
      ) + "\n",
    );
  }
  assert.deepEqual(messages.at(-1), { total: 1, episodes: 3, pass: false });
});
test("malformed JSON cannot claim a point", () => {
  const r = spawnSync(
    process.execPath,
    ["desk/run.mjs", "--stdio", "--case", simple],
    { input: "{invalid\n", encoding: "utf8", timeout: 5000 },
  );
  assert.equal(r.status, 0);
  assert.equal(JSON.parse(r.stdout.trim().split("\n").at(-1)).total, 0);
});
test("one input stream can terminate all three tasks without resetting the session score", () => {
  const r = spawnSync(
    process.execPath,
    ["desk/run.mjs", "--stdio", "--seed", "0"],
    { input: '{"op":"stop"}\n'.repeat(3), encoding: "utf8", timeout: 5000 },
  );
  assert.equal(r.status, 0);
  const rows = r.stdout.trim().split("\n").map(JSON.parse);
  assert.equal(rows.filter((x) => x.done).length, 3);
  assert.deepEqual(rows.at(-1), { total: 0, episodes: 3, pass: false });
});
