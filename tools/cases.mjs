// Hand-calculated USD labels, in millions, from the source statements.
// These labels are never imported by the agent. Null requires abstention.
export const cases = [
  ["Apple Q2 FY2026 operating cash flow", "AAPL", "cfo", 2026, 2, 28702], // 82627 - 53925
  [
    "How much cash did Apple generate from operations in Q3 2025?",
    "AAPL",
    "cfo",
    2025,
    3,
    27867,
  ], // 81754 - 53887
  ["AAPL Q4 FY2025 sales", "AAPL", "revenue", 2025, 4, 102466], // 416161 - 313695
  ["Q2 FY2025 capex for Apple", "AAPL", "capex", 2025, 2, 3071], // 6011 - 2940
  ["Apple free cash flow Q2 2025", "AAPL", "fcf", 2025, 2, 20881], // 53887 - 29935 - 3071
  ["Microsoft Q3 FY2025 cash from operations", "MSFT", "cfo", 2025, 3, 37044],
  ["MSFT R&D spend in Q4 FY 2025", "MSFT", "rd", 2025, 4, 8829], // 32488 - 23659
  [
    "What were Nvidia’s revenues for 2025 Q4?",
    "NVDA",
    "revenue",
    2025,
    4,
    39331,
  ],
  ["Q1 2025 Amazon operating cash flow", "AMZN", "cfo", 2025, 1, 17015], // same end as a trailing year
  ["Amazon Q2 2025 CFO", "AMZN", "cfo", 2025, 2, 32515],
  ["Meta Q3 2025 net income", "META", "income", 2025, 3, 2709],
  ["Alphabet Q2 2025 operating profit", "GOOGL", "op", 2025, 2, 31271],
  [
    "How much operating cash did Tesla make in Q4 FY25?",
    "TSLA",
    "cfo",
    2025,
    4,
    3813,
  ],
  ["Netflix Q4 FY2025 net profit", "NFLX", "income", 2025, 4, 2418.521],
  ["Apple Q1 2025 cash flow from operations", "AAPL", "cfo", 2025, 1, 29935],
  ["Amazon Q3 FY2025 R&D", "AMZN", "rd", 2025, 3, null],
  ["NVDA Q2 2025 free cash flow", "NVDA", "fcf", 2025, 2, null],
  ["Apple Q4 2029 revenue", "AAPL", "revenue", 2029, 4, null],
  ["Tesla Q4 2025 EBITDA", "TSLA", null, 2025, 4, null],
  ["MSFT cash from operations FY2025", "MSFT", "cfo", 2025, null, null],
  ["Apple and Microsoft sales in Q2 2025", null, "revenue", 2025, 2, null],
  ["Apple Q2 2025 net income per share", "AAPL", null, 2025, 2, null],
  ["How did Microsoft revenue grow in Q2 2025?", "MSFT", null, 2025, 2, null],
  ["Nvidia FY2025 Q1 revenue", "NVDA", "revenue", 2025, 1, 26044],
];
