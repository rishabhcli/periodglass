import {
  ask,
  research,
  days,
  cash,
  dollars,
  metrics,
  sourceURL,
} from "./agent.mjs";
const $ = (s) => document.querySelector(s),
  $$ = (s) => [...document.querySelectorAll(s)];
const escape = (s) =>
  String(s).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const read = async (name) => {
  const r = await fetch(`data/${name}.json`);
  if (!r.ok) throw Error("Missing " + name);
  return r.json();
};
const date = (s) =>
  new Date(s + "T00:00:00Z").toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
const period = (f) => `${date(f.start)} to ${date(f.end)}`;
const qName = (p) => `Q${p.q} FY${p.fy}`;
let db, r, plan, lab, baseline, lastTrigger;
const current = () => `${plan.ticker} ${qName(plan)} ${metrics[plan.metric]}`;
const fileLink = (f) =>
  `<a href="${sourceURL(db.companies[plan.ticker], f)}" target="_blank" rel="noopener">${db.companies[plan.ticker].docs[f.accn].form} filed ${date(db.companies[plan.ticker].docs[f.accn].filed)} <span aria-hidden="true">↗</span></a>`;
function term(f) {
  const label =
    plan.metric === "fcf"
      ? `${f.metric === "cfo" ? "Operating cash" : "PP&E"} · `
      : "";
  return `<div class="term"><div class="row"><span class="role">${label}${f.role}</span><strong>${f.sign === -1 ? "− " : f.sign === 1 && r.refs?.[0] !== f ? "+ " : ""}${cash(f.val)}</strong></div><p class="small">${period(f)} · ${days(f.start, f.end)} days</p>${fileLink(f)}</div>`;
}
function render() {
  const { ticker, fy, q, metric } = plan;
  const company = db.companies[ticker];
  const ok = r.value !== null;
  $("#ask").value =
    innerWidth < 600
      ? `${ticker} Q${q} FY${fy} ${{ cfo: "CFO", fcf: "FCF", rd: "R&D", capex: "Capex", income: "Net income", op: "Operating profit", revenue: "Sales" }[metric]}`
      : current();
  $("#ask").scrollLeft = 0;
  for (const k of ["ticker", "fy", "metric"]) $("#" + k).value = plan[k];
  $$("[data-q]").forEach((b) =>
    b.setAttribute("aria-pressed", b.dataset.q == q),
  );
  const title = `<div class="row"><span class="eyebrow">${company.name} / ${qName(plan)}</span><span class="pill ${ok ? "" : "warn"}">${r.kind || "Withheld"}</span></div><h2>${metrics[metric]}</h2>`;
  let explanation = r.reason;
  if (ok) {
    if (metric === "fcf")
      explanation =
        "Operating cash less purchases of property, plant and equipment. This definition can differ from the company’s own measure.";
    else if (r.refs.length > 1)
      explanation = `The ${days(r.refs[0].start, r.refs[0].end)}-day figure includes ${q === 2 ? "Q1" : `Q1 through Q${q - 1}`}. Remove <strong>${cash(r.refs[1].val)}</strong> to isolate the ${days(r.start, r.end)} days in Q${q}.`;
    else
      explanation = `This filing gives a standalone ${days(r.start, r.end)}-day amount.${r.excluded.length ? " A longer period ends on the same date." : ""}`;
  }
  if (r.conflict) {
    const [a, b, c] = r.conflict;
    explanation = `The filing says <strong>${cash(a.val)}</strong>. Subtraction gives <strong>${cash(b.val - c.val)}</strong>. The difference is ${dollars(Math.abs(a.val - (b.val - c.val)))}. I can’t tell why from these facts alone.`;
  }
  $("#answer").innerHTML =
    title +
    `<div class="amount">${ok ? cash(r.value) : r.conflict ? "Figures differ" : "No figure"}</div><p class="explain">${explanation}</p>` +
    (ok
      ? `<p class="small" style="margin-top:8px">${period(r)} · ${days(r.start, r.end)} days</p>`
      : "");
  let evidence = `<h2>${ok ? "Source calculation" : r.conflict ? "Conflicting evidence" : "Coverage"}</h2><p class="small">${ticker} · SEC EDGAR · ${qName(plan)}</p>`;
  if (ok) {
    const checks = r.checks || [r.direct].filter(Boolean);
    evidence += `<div class="terms">${r.refs.map(term).join("")}</div><div class="sum row"><span>Q${q} alone</span><strong>${dollars(r.value)}</strong></div>`;
    if (checks.length)
      evidence += `<div class="goodbox">${checks.map((f) => `${metrics[f.metric]} also appears separately at ${cash(f.val)}. ${fileLink(f)}`).join("<br>")}</div>`;
    else if (r.refs.length === 2 && metric !== "fcf")
      evidence += `<div class="goodbox">Both filings start on ${date(r.refs[0].start)}. Subtracting the shorter period leaves Q${q} alone.</div>`;
    if (r.excluded.length)
      evidence += `<div class="warnbox">Excluded ${r.excluded.map((f) => `${cash(f.val)} over ${days(f.start, f.end)} days`).join(" and ")}. Same end date, different duration.</div>`;
  } else if (r.conflict) {
    evidence += `<div class="terms">${r.conflict.map(term).join("")}</div><div class="warnbox">No quarter amount exported. Compare the statements before quoting either figure.</div>`;
  } else {
    evidence += `<p style="margin:18px 0">${r.reason}</p><p class="small">Coverage is limited to selected US GAAP tags in the original 10-Q and 10-K filings. Another tag or later filing may contain the amount.</p><div class="resultrow"><button id="reset">Return to Apple Q2 FY2026</button></div>`;
  }
  $("#evidence").innerHTML = evidence;
  $("#reset")?.addEventListener("click", () =>
    run("Apple Q2 FY2026 operating cash flow"),
  );
  let points = [];
  const firstYear = fy === 2023 ? 2023 : fy - 1;
  for (let y = firstYear; y < firstYear + 2; y++)
    for (let i = 1; i <= 4; i++)
      points.push(research(db, { ticker, metric, fy: y, q: i }));
  const values = points.map((a) => a.value ?? 0),
    high = Math.max(0, ...values),
    low = Math.min(0, ...values),
    span = high - low || 1,
    zero = (100 * -low) / span;
  $("#history").innerHTML =
    `<div class="row"><h3>Quarter by quarter</h3><span class="small">USD billions</span></div><div class="bars">${points
      .map((p, i) => {
        const { fy: y, q: n } = p.plan;
        const value = p.value;
        const bv =
          value === null
            ? "N/A"
            : (value / 1e9).toLocaleString("en-US", {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              });
        const label =
          qName(p.plan) + ": " + (value === null ? p.reason : dollars(value));
        return `<button type="button" class="bar ${value === null ? "na" : ""}" data-i="${i}" title="${label}" aria-pressed="${fy === y && n === q}"><span class="bv">${bv}</span><span class="column"><span class="zero" style="bottom:${zero}%"></span>${value !== null ? `<i class="${value < 0 ? "negative" : ""}" style="bottom:${value < 0 ? zero + (100 * value) / span : zero}%;height:${(100 * Math.abs(value)) / span}%"></i>` : ""}</span><span class="bx">Q${n} ’${String(y).slice(2)}</span><span class="sr"> ${label}</span></button>`;
      })
      .join(
        "",
      )}</div><p class="chartnote">Select a quarter to inspect it.${points.some((a) => a.value === null) ? " × means missing or disputed." : ""}</p>`;
  $$(".bar").forEach(
    (b, i) =>
      (b.onclick = () => {
        apply(points[i]);
        $(".bar[aria-pressed=true]").focus({ preventScroll: true });
      }),
  );
  $("#trace").textContent = `View run · ${r.steps.length} steps`;
  $("#export").textContent = ok ? "Download evidence" : "Download review";
  $("#feedback").textContent = "";
  const hash = [ticker, metric, fy, q].join("/");
  if (location.hash !== "#" + hash) history.replaceState(null, "", "#" + hash);
}
function apply(result) {
  $("#notice").hidden = true;
  plan = result.plan;
  r = result;
  render();
}
function run(text) {
  const a = ask(db, text, plan);
  if (!a.plan) {
    $("#notice").innerText = a.reason + " The previous result is still shown.";
    $("#notice").hidden = false;
    $("#ask").focus();
    return;
  }
  if (a.plan.fy < 2023 || a.plan.fy > 2026) {
    $("#notice").innerText =
      "This snapshot covers FY2023 through FY2026 only. The previous result is still shown.";
    $("#notice").hidden = false;
    return;
  }
  apply(a);
}
function choose(extra) {
  const { ticker, metric, fy, q } = { ...plan, ...extra };
  apply(research(db, { ticker, metric, fy, q }));
}
function show(title, body) {
  const modal = $("#modal");
  $("#dialogTitle").textContent = title;
  $("#panel").innerHTML = body;
  if (!modal.open) {
    lastTrigger = document.activeElement;
    modal.showModal();
  }
  modal.scrollTop = 0;
  $("#close").focus({ preventScroll: true });
}
function steps(items) {
  return `<ol>${items.map((s) => `<li><strong>${escape(s.name)}</strong><p>${escape(s.detail)}</p>${s.id ? `<div class="logged">Span ${s.id} · ${s.us} µs</div>` : ""}</li>`).join("")}</ol>`;
}
function details() {
  const company = db.companies[plan.ticker];
  show(
    "Current run",
    `<p>${current()}</p><p class="small">Live browser calculation. The Eval lab has the recorded Future AGI spans.</p>${steps(r.steps)}<h3>SEC source records</h3>${[...(r.refs || r.conflict || []), ...(r.checks || []), ...(r.direct ? [r.direct] : []), ...(r.excluded || [])].map((f) => `<p>${fileLink(f)} · ${dollars(f.val)}<br>${period(f)}<br><span class="logged">${company.tags[f.metric]}<br>${f.accn}</span></p>`).join("") || "<p>No usable source.</p>"}<a href="https://data.sec.gov/api/xbrl/companyfacts/CIK${String(company.cik).padStart(10, "0")}.json" target="_blank" rel="noopener">Company Facts JSON</a>`,
  );
}
function scores() {
  const n = lab.runs.length;
  show(
    "Eval lab",
    `<p>Can a filing lookup isolate one quarter? Future AGI’s local evaluator checked exact dollar amounts or an explicit abstention.</p><div class="scores"><div class="score">First matching fact<strong>${baseline.total} / ${n}</strong></div><div class="score">Periodglass<strong>${lab.total} / ${n}</strong></div></div><p>The first lookup took Apple’s six-month cash figure for Q2. The agent now looks for the earlier filing, checks the start date and subtracts Q1.</p><p class="small">Recorded during development with traceAI and Agent Learning Kit. These ${n} hand-labeled examples are regression checks, not an independent accuracy estimate. Select a question for its spans.</p>${lab.runs.map((x, i) => `<button class="navbtn" data-case="${i}"><span>${escape(x.question)}</span><small>${baseline.runs[i].score ? "Pass" : "Miss"} / ${x.score ? "Pass" : "Miss"}</small></button>`).join("")}`,
  );
  $$("[data-case]").forEach((b, i) => (b.onclick = () => trace(i)));
}
function trace(i) {
  const a = lab.runs[i],
    b = baseline.runs[i];
  show(
    "Recorded trace",
    `<button class="linklike" id="back">All evaluations</button><h3>${escape(a.question)}</h3><div class="scores"><div class="score">First match<strong>${cash(b.value)}</strong></div><div class="score">Periodglass<strong>${cash(a.value)}</strong></div></div><p>Expected: ${dollars(a.expected)} · Exact match: ${a.score}/1</p><p class="logged">Future AGI traceAI · ${a.tid}</p>${steps(a.spans)}<h3>Baseline trace</h3><p class="logged">${b.tid}</p>${steps(b.spans)}`,
  );
  $("#back").onclick = scores;
}
function guide() {
  show(
    "Using Periodglass",
    `<p>Ask for one measure, company and fiscal quarter. Try “Microsoft Q3 2025 operating cash flow”, then “What about Q4?” The active selection supplies any missing fields. Press / to focus the question.</p><h3>Scope</h3><p>Eight issuers. FY2023 to FY2026 where available. All dates are fiscal, so Q1 need not start in January. This local snapshot ends ${date(db.cutoff)}. There are no forecasts, segment splits or market prices.</p><h3>How to read the answer</h3><p>Reported means the filing gives a standalone quarter. Derived means the agent subtracted a shorter cumulative period with the same start date. Reconciled means both methods agree exactly. Calculated free cash flow is operating cash less PP&E purchases.</p><p>Disputed amounts stay out of the result even if the difference could be rounding. Missing values are never treated as zero. Later restatements and company-specific tags can change a figure.</p><h3>What runs here?</h3><p>A small nearest-neighbor text classifier routes questions to financial measures. Deterministic tools check the evidence. Nothing you type is sent to a model. Copy link shares just the selected fields.</p><p><a href="https://www.sec.gov/search-filings/edgar-application-programming-interfaces" target="_blank" rel="noopener">SEC data definitions</a> · <a href="https://github.com/rishabhcli/periodglass" target="_blank" rel="noopener">Source code</a></p>`,
  );
}
function save() {
  const company = db.companies[plan.ticker];
  const add = (f) => ({
    ...f,
    tag: company.tags[f.metric],
    filing: company.docs[f.accn],
    url: sourceURL(company, f),
  });
  const receipt = {
    snapshot: db.cutoff,
    question: current(),
    currency: "USD",
    ...r,
    refs: r.refs?.map(add),
    conflict: r.conflict?.map(add),
    direct: r.direct ? add(r.direct) : undefined,
    checks: r.checks?.map(add),
    excluded: r.excluded?.map(add),
  };
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob([JSON.stringify(receipt, null, 2)], { type: "application/json" }),
  );
  link.download = `${plan.ticker}-${plan.metric}-${plan.fy}-Q${plan.q}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 3000);
  $("#feedback").textContent = "JSON prepared";
}
function fromHash() {
  const [ticker, metric, y, n] = location.hash.slice(1).split("/");
  const fy = Number(y),
    q = Number(n);
  if (
    Object.hasOwn(db.companies, ticker) &&
    Object.hasOwn(metrics, metric) &&
    [2023, 2024, 2025, 2026].includes(fy) &&
    [1, 2, 3, 4].includes(q)
  )
    run(`${ticker} Q${q} FY${fy} ${metrics[metric]}`);
  else run("Apple Q2 FY2026 operating cash flow");
}
async function init() {
  [db, lab, baseline] = await Promise.all(
    ["filings", "evaluation", "baseline"].map(read),
  );
  const companies = Object.entries(db.companies);
  $("#ticker").innerHTML = companies
    .map(([k, c]) => `<option value="${k}">${k} · ${c.name}</option>`)
    .join("");
  $("#metric").innerHTML = Object.entries(metrics)
    .map(([k, n]) => `<option value="${k}">${n}</option>`)
    .join("");
  $("#fy").innerHTML = [2026, 2025, 2024, 2023]
    .map((y) => `<option value="${y}">FY ${y}</option>`)
    .join("");
  $("#quarters").innerHTML = [1, 2, 3, 4]
    .map((q) => `<button data-q="${q}">Q${q}</button>`)
    .join("");
  $("#foot").textContent =
    `${companies.length} companies · ${companies.reduce((n, [, c]) => n + Object.keys(c.docs).length, 0)} filings · Snapshot ${date(db.cutoff)}`;
  $("#run").disabled = false;
  $("#query").onsubmit = (e) => {
    e.preventDefault();
    run($("#ask").value);
  };
  $$("[data-ask]").forEach((b) => (b.onclick = () => run(b.dataset.ask)));
  $$("[data-q]").forEach(
    (b) => (b.onclick = () => choose({ q: +b.dataset.q })),
  );
  $$("select").forEach(
    (s) =>
      (s.onchange = () =>
        choose({ [s.id]: s.id === "fy" ? +s.value : s.value })),
  );
  $("#lab").onclick = scores;
  $("#guide").onclick = guide;
  $("#trace").onclick = details;
  $("#close").onclick = () => $("#modal").close();
  $("#modal").onclose = () => {
    if (document.activeElement === document.body)
      lastTrigger?.focus({ preventScroll: true });
  };
  $("#export").onclick = save;
  $("#copy").onclick = async () => {
    try {
      await navigator.clipboard.writeText(location.href);
      $("#feedback").textContent = "Link copied";
    } catch {
      show("Share this view", `<p>${escape(location.href)}</p>`);
    }
  };
  window.addEventListener("keydown", (e) => {
    if (
      e.key === "/" &&
      !e.metaKey &&
      !e.ctrlKey &&
      !$("#modal").open &&
      document.activeElement !== $("#ask")
    ) {
      e.preventDefault();
      $("#ask").select();
    }
  });
  window.addEventListener("hashchange", fromHash);
  fromHash();
}
init().catch((err) => {
  $("#notice").hidden = false;
  $("#notice").textContent =
    "Could not load the snapshot. Reload the page or use the local server in the README.";
  console.error(err);
});
