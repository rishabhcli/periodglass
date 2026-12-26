// Pull SEC Company Facts and Submissions one at a time, well under 10 requests/s.
import fs from "node:fs/promises";
import { setTimeout as pause } from "node:timers/promises";
const cache = process.env.CACHE || ".cache";
await fs.mkdir(cache, { recursive: true });
const cutoff = "2026-12-26";
const issuers = [
  ["AAPL", "Apple", 320193],
  ["MSFT", "Microsoft", 789019],
  ["NVDA", "Nvidia", 1045810],
  ["AMZN", "Amazon", 1018724],
  ["GOOGL", "Alphabet", 1652044],
  ["META", "Meta", 1326801],
  ["TSLA", "Tesla", 1318605],
  ["NFLX", "Netflix", 1065280],
];
const concepts = {
  cfo: "NetCashProvidedByUsedInOperatingActivities",
  capex: "PaymentsToAcquirePropertyPlantAndEquipment",
  revenue: "RevenueFromContractWithCustomerExcludingAssessedTax",
  income: "NetIncomeLoss",
  op: "OperatingIncomeLoss",
  rd: "ResearchAndDevelopmentExpense",
};
async function get(key, url) {
  const path = cache + "/" + key + ".json";
  try {
    return JSON.parse(await fs.readFile(path, "utf8"));
  } catch (e) {
    if (e.code !== "ENOENT") throw e;
  }
  if (!process.env.SEC_CONTACT)
    throw Error(
      "Set SEC_CONTACT to your contact email for the EDGAR fair access header.",
    );
  await pause(420);
  const r = await fetch("https://data.sec.gov/" + url, {
    headers: {
      "User-Agent": `Periodglass research ${process.env.SEC_CONTACT}`,
    },
    signal: AbortSignal.timeout(40000),
  });
  if (!r.ok) throw Error(key + " " + r.status);
  const data = await r.json();
  await fs.writeFile(path, JSON.stringify(data));
  return data;
}
const db = { cutoff, concepts, companies: {} };
for (const [ticker, name, cik] of issuers) {
  const CIK = "CIK" + String(cik).padStart(10, "0") + ".json";
  const company = await get(ticker, "api/xbrl/companyfacts/" + CIK);
  const sub = await get(ticker + "-sub", "submissions/" + CIK);
  const recent = sub.filings.recent;
  for (const piece of sub.filings.files.filter(
    (f) => f.filingTo >= "2023-01-01",
  )) {
    if (!/^CIK\d+-submissions-\d+\.json$/.test(piece.name))
      throw Error("Bad archive name");
    const older = await get(piece.name, "submissions/" + piece.name);
    for (const field of [
      "form",
      "accessionNumber",
      "filingDate",
      "reportDate",
      "primaryDocument",
    ])
      recent[field].push(...older[field]);
  }
  const tags = { ...concepts };
  if (["NVDA", "NFLX", "GOOGL", "TSLA"].includes(ticker))
    tags.revenue = "Revenues";
  if (+sub.cik !== cik || +company.cik !== cik) throw Error(ticker + " CIK");
  const filings = {};
  for (let i = 0; i < recent.form.length; i++) {
    const a = recent.accessionNumber[i];
    if (
      !/^10-[KQ](\/A)?$/.test(recent.form[i]) ||
      recent.reportDate[i] < "2022-01-01" ||
      recent.filingDate[i] > cutoff
    )
      continue;
    if (!/^[\w.-]+\.htm(l)?$/.test(recent.primaryDocument[i]))
      throw Error("Unexpected document: " + recent.primaryDocument[i]);
    filings[a] = {
      end: recent.reportDate[i],
      filed: recent.filingDate[i],
      form: recent.form[i],
      doc: recent.primaryDocument[i],
    };
  }
  const facts = [];
  for (const [metric, tag] of Object.entries(tags))
    for (let { start, end, accn, fy, fp, val, form, filed } of company.facts[
      "us-gaap"
    ][tag]?.units.USD || []) {
      const file = filings[accn];
      if (
        !file ||
        file.end !== end ||
        fy < 2023 ||
        fy > 2026 ||
        !start ||
        !["Q1", "Q2", "Q3", "FY"].includes(fp)
      )
        continue;
      if (
        !Number.isSafeInteger(val) ||
        file.form !== form ||
        file.filed !== filed
      )
        throw Error("Unexpected filing " + accn);
      facts.push({
        metric,
        start,
        end,
        fy,
        q: fp === "FY" ? 4 : +fp[1],
        accn,
        val,
      });
    }
  const docs = Object.fromEntries(
    Object.entries(filings).filter(([k]) => facts.some((f) => f.accn === k)),
  );
  db.companies[ticker] = { name, cik, docs, facts, tags };
  console.log(
    ticker,
    company.entityName,
    Object.keys(docs).length,
    "filings",
    Object.keys(concepts)
      .map((k) => k + ":" + facts.filter((f) => f.metric === k).length)
      .join(" "),
  );
}
await fs.writeFile("web/data/filings.json", JSON.stringify(db));
