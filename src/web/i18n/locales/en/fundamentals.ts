// en messages for the stock fundamentals block. Keys are camelCase; the
// parity test (tests/i18n.test.ts) requires both locales to carry
// identical keys.
export default {
  title: "Fundamentals",
  marketCap: "Market cap",
  trailingPe: "P/E (TTM)",
  epsTtm: "EPS (TTM)",
  dividendYield: "Dividend yield",
  range52Week: "52-week range",
  nextEarnings: "Next earnings",
  loading: "Loading…",
  unavailable: "Fundamentals unavailable.",
  sourceNote: "Source: Yahoo Finance · {time}",
  back: "Back to watchlist",
  scoreTeaser: "Score {index}",
  insiderTitle: "Insider transactions",
  insiderBuy: "Buy",
  insiderSell: "Sale",
  insiderOther: "Other",
  insiderNet: "Last 6 months: {buys} buys · {sells} sales · net {shares} shares",
  insiderNone: "No insider data reported.",
  holdersTitle: "Institutional holders",
  holdersNote:
    "Quarterly filing data (13F), as of {date}. Positions are reported with a lag, not tracked live; changes are against each holder's previous filing.",
  holdersSummary: "{pct} held by {count} institutions",
  holdersNone: "No institutional data reported.",
  sharesUnit: "shares",
}
