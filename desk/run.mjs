import { createInterface } from "node:readline";
import { randomInt } from "node:crypto";
import { cases, sample, reset } from "./environment.mjs";
import { analyst, idle, shortcut } from "./policies.mjs";
const args = process.argv.slice(2),
  flag = (k) => args.includes(k),
  option = (k) => args[args.indexOf(k) + 1];
const stress = flag("--stress");
const seed = flag("--seed") ? Number(option("--seed")) : randomInt(0x100000000);
const ids = flag("--case")
  ? [option("--case")]
  : flag("--all")
    ? cases()
    : sample(seed);
const print = (v) => console.log(JSON.stringify(v));
if (flag("--stdio")) {
  const lines = createInterface({
    input: process.stdin,
    crlfDelay: Infinity,
    terminal: false,
  });
  const input = lines[Symbol.asyncIterator]();
  let total = 0;
  outer: for (const id of ids) {
    const env = reset(id, { stress });
    print({ done: false, reward: 0, observation: env.observation });
    while (true) {
      const line = await input.next();
      if (line.done) break outer;
      let a;
      try {
        a = JSON.parse(line.value);
      } catch {
        a = null;
      }
      const result = env.step(a);
      print(result);
      if (result.done) {
        total += result.reward;
        break;
      }
    }
  }
  lines.close();
  process.stdin.pause();
  print({ total, episodes: ids.length, pass: total === ids.length });
} else {
  const policies = { analyst, idle, shortcut },
    score = { analyst: 0, idle: 0, shortcut: 0 };
  let held = 0;
  if (!flag("--all") && !flag("--case")) console.log("Seed", seed);
  console.log(stress ? "Synthetic practice amounts" : "SEC snapshot");
  for (const id of ids) {
    const row = {};
    const draws = [Math.random(), Math.random()];
    for (const [name, policy] of Object.entries(policies)) {
      let index = 0;
      const env = reset(id, { stress, draw: () => draws[index++] });
      const result = policy(env.observation, (a) => {
        const r = env.step(a);
        if (name === "analyst") {
          if (a.decision === "hold") held++;
          if (flag("--trace"))
            print({
              id,
              action: a,
              ...(r.observation
                ? { facts: r.observation.facts }
                : { result: r }),
            });
        }
        return r;
      });
      if (result.reward !== Number(name === "analyst")) {
        console.error(id, name, result);
        process.exitCode = 1;
      }
      row[name] = result.reward;
      score[name] += result.reward;
    }
    if (!flag("--all")) console.log(id, row);
  }
  print({ episodes: ids.length, held, score });
}
