# Periodglass

Apple’s cash flow statement for Q2 FY2026 shows $82.627 billion from operations. That figure covers six months. How much belongs to Q2 alone?

[Open the filing explorer](https://rawcdn.githack.com/rishabhcli/periodglass/2bd7394bc75f6084c36e53abd73f577f972f7a59/web/index.html) · [Evaluation screenshot](proof/eval.png) · [Trace screenshot](proof/trace.png)

The demo host may show an external content notice. “Open the page” loads the app without a sign-in. [Watch the captioned walkthrough](proof/demo.mp4) or [read its captions](proof/demo.vtt).

Start with the [May 1 filing](https://www.sec.gov/Archives/edgar/data/320193/000032019326000013/aapl-20260328.htm). Its cash flow statement starts on September 28, 2025. The [January 30 filing](https://www.sec.gov/Archives/edgar/data/320193/000032019326000006/aapl-20251227.htm) starts on the same day and ends 91 days earlier. Subtract $53.925 billion for Q1 and the remaining 91 days account for $28.702 billion.

Periodglass is a small research agent for analysts checking a quarterly number before quoting it. Ask for a single measure, then try a follow-up such as “What about Q3?” The selected company, fiscal year and measure carry over. Change them in the controls or in the question. Download evidence saves the original filing URLs, dates, tags and signed calculation as JSON. Nothing you type goes to an external model.

## Best RL environment: the filing desk

An analyst has to decide whether a quarterly figure belongs in a model. Can an agent earn a point by supplying the right dollar amount without opening the filing?

```sh
npm ci --ignore-scripts
npm run desk -- --seed 42
npm run desk -- --case NVDA:2024:2:income --trace
npm run desk -- --all
npm run desk -- --all --stress
npm run test:desk
```

The first run gives each policy the same three tasks. In the Nvidia replay, the standalone quarter and the subtraction differ by $1 million. The analyst holds the figure and cites all three rows. The shortcut computes the same answer, drops the citations and awards itself a point. The environment gives it zero.

The December 26 snapshot yields 682 tasks across eight issuers. The reference policy passed 682, including 19 holds. The idle policy and the shortcut each scored zero. These are checks on a public dataset. The reference policy uses the existing Periodglass resolver. The environment builds its own answer key from filing dates and amounts. It uses Future AGI Agent Learning Kit’s local evaluator to grade the evidence roles, decision and whole-dollar result. No model training or hosted service is required.

`--stress` changes the amounts in memory and can flip agreement to disagreement. Each policy sees the same adjusted figures. These numbers are synthetic. The seed selects the documents only. Running again generates fresh receipts and fresh stress amounts.

### Try another policy

`node desk/run.mjs --stdio --seed 42` reads one JSON action per line and writes one JSON observation or result per line. A session starts with the question, available filings and four actions left. For a new set of questions, omit the seed. `--all` runs the catalog. In JavaScript, `reset(id)` in `desk/environment.mjs` returns the initial `observation` and a `step(action)` function. `cases()` lists the IDs.

1. Open a filing by its accession number: `{"op":"open","accn":"0001564590-22-035087"}`. This example uses the first filing for seed 42. The returned facts include dates, amounts and individual receipt IDs. The agent keeps earlier observations.
2. File one decision. For a lookup, a valid action has the shape `{"op":"file","decision":"publish","usd":6628000000,"evidence":{"direct":"<receipt>"}}`. Each receipt must come from the current episode. A number by itself earns nothing.
3. For a derived quarter, cite `total` and `prior` and subtract the earlier cumulative amount from the later one. For an audit, cite both and the standalone `direct` row. If the results disagree, use `"decision":"hold","usd":null` and supply the same evidence.

Opening a filing costs one action. A duplicate read, a malformed action or a fourth read ends the episode with zero. Only the first final decision counts. After each terminal result the next question follows, then a session summary. Passing requires a point on every task. The JSON interface separates a policy’s answers from the grader. It cannot prevent a person with write access from changing the grader itself.

## Two ways to challenge it

- Amazon Q1 FY2025 operating cash flow. A twelve-month amount and a quarterly amount end on the same day. Inspect the excluded value in the source panel.
- Nvidia Q2 FY2024 net income. The reported quarter gives $6.188 billion. The difference of two filings gives $6.189 billion. Periodglass shows all three source facts and leaves the result empty. Rounding could explain that difference. The data alone cannot confirm it.

## Run it

Use Node 22 or later. No API key or package installation is needed for the browser app or the model tests.

```sh
git clone https://github.com/rishabhcli/periodglass.git
cd periodglass
npm test
npm start
```

Open http://127.0.0.1:4146/. All web assets, including the filing snapshot, live under `web/`. Serve that directory over HTTP rather than opening its HTML directly.

For the developer checks, leave the server running and use a second terminal in the project directory:

```sh
npm ci --ignore-scripts
npx playwright install chromium
npm run browser
node tools/evaluate.mjs --baseline
npm run evidence
```

The last two commands refresh the recorded evaluations. IDs and timings change. Reload the browser after running both. To use an existing Chromium binary, set `CHROME` to its executable path.

## Decision process

A nearest-neighbor classifier fits weighted word and word-pair features to the short phrase bank in `web/agent.mjs`. A constrained parser extracts the issuer and fiscal period. Ambiguous measures, unsupported words and requests for a forecast prompt clarification. The score shown in the run view measures text similarity, not the probability that a number is right.

The planner asks for standalone and cumulative facts with the requested end date. If it finds a cumulative total, it retrieves the previous filing and tests the fiscal start dates. It checks that the remaining interval fits a quarter and that every signed amount sums exactly in integer dollars. If both paths exist, their dates and values must agree. Free cash flow requires a second plan for purchases of property, plant and equipment. It uses a simple operating cash less PP&E definition, which may differ from an issuer’s own metric.

## What the evaluation changed

In `tools/cases.mjs`, 16 questions have hand-calculated dollar answers and eight require abstention. The first-match baseline gets the intended fields and takes the first matching fact without checking its duration. It scored 10/24. The Apple result showed why matching the filing alone was insufficient. Periodglass now checks the duration and obtains the earlier cutoff. It scored 24/24 on these same development cases. This is a regression set, not a general accuracy estimate. Separate tests cover all 896 selector combinations including 19 conflicts and compare 136 complete years with annual filings.

[Future AGI traceAI](https://github.com/future-agi/traceAI) records each tool result in a child `FITracer` span exported in memory via OpenTelemetry. Child times measure recording overhead. Only the root covers the whole run. [Agent Learning Kit](https://github.com/future-agi/agent-learning-kit) runs `LocalEvaluator` with `equals` against an integer dollar string or `ABSTAIN`. Eval lab displays those recorded runs. View run shows the current calculation. No hosted judge, cloud tracing account or fabricated score is involved.

## Data and limits

All 991 retained amounts matched the tag, currency and dates in the [123 original inline XBRL documents](proof/sources.json). The snapshot uses the SEC’s [Company Facts and Submissions APIs](https://www.sec.gov/search-filings/edgar-application-programming-interfaces) through December 26, 2026. It contains 991 USD facts from 123 original filing periods for Apple, Microsoft, Nvidia, Amazon, Alphabet, Meta, Tesla and Netflix. The years are fiscal 2023 to 2026. Coverage varies by tag and date. No later-period comparatives, custom issuer extensions, currency conversions or predictions. A missing value does not mean zero. A company can later revise a number.

To refresh, set `SEC_CONTACT` to your contact email for the SEC fair access header. Run `node tools/collect.mjs` for the fixed cutoff and `node tools/audit.mjs` for a direct cross-check against the original inline XBRL. Both cache files under `.cache/` and pace requests. A refresh can differ as SEC metadata changes. Review any diff and rerun the tests before publishing.

Built for Geek Room × Future AGI Hacks, Research and knowledge work. Work on Periodglass began December 26, 2026. A ChatGPT coding agent wrote the application, tests and supporting material. No analyst study has been conducted.
