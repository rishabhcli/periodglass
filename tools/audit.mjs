// Verify the captured JSON against the inline XBRL in each primary SEC document.
import fs from "node:fs/promises";
import { setTimeout as pause } from "node:timers/promises";
import { sourceURL } from "../web/agent.mjs";
const db = JSON.parse(await fs.readFile("web/data/filings.json"));
const cache = process.env.CACHE || ".cache";
await fs.mkdir(cache, { recursive: true });
const field = (s, name) =>
  new RegExp(`\\b${name}=["']([^"']*)["']`, "i").exec(s)?.[1];
export function scan(html) {
  const ctx = new Map(),
    usd = new Set(),
    found = new Set();
  for (const [, attrs, body] of html.matchAll(
    /<xbrli:context\b([^>]+)>([\s\S]*?)<\/xbrli:context>/gi,
  )) {
    if (/<(?:xbrli:segment|xbrli:scenario)\b/i.test(body)) continue;
    const dates = [
      ...body.matchAll(/<xbrli:(?:startDate|endDate)>([\d-]+)</gi),
    ].map((m) => m[1]);
    if (dates.length === 2) ctx.set(field(attrs, "id"), dates.join("|"));
  }
  for (const [, attrs, body] of html.matchAll(
    /<xbrli:unit\b([^>]+)>([\s\S]*?)<\/xbrli:unit>/gi,
  ))
    if (!/divide/i.test(body) && /iso4217:USD</i.test(body))
      usd.add(field(attrs, "id"));
  for (const [, attrs, body] of html.matchAll(
    /<ix:nonfraction\b([^>]+)>([\s\S]*?)<\/ix:nonfraction>/gi,
  )) {
    const tag = field(attrs, "name");
    if (!tag?.startsWith("us-gaap:") || !usd.has(field(attrs, "unitref")))
      continue;
    const dates = ctx.get(field(attrs, "contextref"));
    if (!dates) continue;
    const text = body.replace(/<[^>]*>/g, "").replace(/,|\s/g, "");
    const amount = /zero|dash/i.test(field(attrs, "format") || "")
      ? 0
      : Number(text);
    const val =
      Math.round(amount * 10 ** Number(field(attrs, "scale") || 0)) *
      (field(attrs, "sign") === "-" ? -1 : 1);
    if (Number.isSafeInteger(val))
      found.add([tag.slice(8), dates, val].join("|"));
  }
  return found;
}
const rows = [];
for (const [ticker, c] of Object.entries(db.companies))
  for (const [accn, doc] of Object.entries(c.docs)) {
    const src = sourceURL(c, { accn });
    const file = cache + "/" + accn + ".htm";
    let html;
    try {
      html = await fs.readFile(file, "utf8");
    } catch {
      if (!process.env.SEC_CONTACT)
        throw Error(
          "Set SEC_CONTACT to an email for the SEC fair access header",
        );
      await pause(720);
      const res = await fetch(src, {
        headers: {
          "User-Agent": "Periodglass research " + process.env.SEC_CONTACT,
        },
        signal: AbortSignal.timeout(30000),
      });
      if (!res.ok) throw Error(src + " " + res.status);
      html = await res.text();
      await fs.writeFile(file, html);
    }
    const refs = scan(html),
      facts = c.facts.filter((f) => f.accn === accn);
    const missed = facts.filter(
      (f) => !refs.has([c.tags[f.metric], f.start, f.end, f.val].join("|")),
    );
    if (missed.length)
      console.log(
        "Missed",
        ticker,
        accn,
        missed.map((x) => x.metric).join(","),
      );
    rows.push({
      ticker,
      accn,
      checked: facts.length,
      matched: facts.length - missed.length,
      url: src,
    });
    if (rows.length % 15 === 0) console.log(rows.length, "documents");
    if (rows.length === 1 && !refs.size) throw Error("Could not parse XBRL");
  }
console.log(
  "Source documents:",
  rows.length,
  "facts:",
  rows.reduce((a, b) => a + b.checked, 0),
  "matched:",
  rows.reduce((a, b) => a + b.matched, 0),
);
if (rows.some((x) => x.checked !== x.matched)) process.exitCode = 1;
else
  await fs.writeFile(
    "proof/sources.json",
    JSON.stringify(rows, null, 2) + "\n",
  );
