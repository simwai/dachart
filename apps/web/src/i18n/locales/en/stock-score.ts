// en messages for the stock score block. Keys are camelCase; the
// parity test (tests/i18n.test.ts) requires both locales to carry
// identical keys. The check sentences print the metric next to its
// threshold (the TraderFox pattern); the {value} and {reference}
// placeholders are the engine's numbers, formatted by the view model.
export default {
  title: 'Stock score',
  loading: 'Loading…',
  unavailable: 'Score unavailable.',
  aggregate: 'Score {passed}/{run} · Index {index}',
  snowflakeLabel: 'Snowflake diagram',
  snowflakeNoDividend: 'no dividend',
  dimensions: {
    valuation: 'Valuation',
    growth: 'Growth',
    health: 'Financial health',
    profitability: 'Profitability',
    dividend: 'Dividend',
  },
  noDividend:
    'No dividend — the company pays none. A payout policy is not a quality defect, so this dimension stays out of the total.',
  noData: 'No data',
  financialSectorNote:
    'For financial stocks these leverage checks are only of limited use in this form.',
  roeDistortedNote: 'ROE distorted by share buybacks.',
  valuationNote:
    'Absolute thresholds: without a peer comparison they favour cheap-looking sectors (e.g. banks, autos) over asset-light compounders.',
  checks: {
    peTrailing: 'P/E (TTM) {value} — below 20',
    peForward: 'Forward P/E {value} — below 20',
    peg: 'PEG {value} — between 0 and 1',
    priceToSales: 'Price/sales {value} — below 3',
    evEbitda: 'EV/EBITDA {value} — below 12',
    priceToBook: 'Price/book {value} — below 3',
    revenueGrowthPositive: 'Revenue growth {value} — above 0%',
    revenueGrowthStrong: 'Revenue growth {value} — above 10%',
    earningsGrowthPositive: 'Earnings growth {value} — above 0%',
    earningsGrowthStrong: 'Earnings growth {value} — above 10%',
    forwardEpsGrowth: 'Forward EPS {value} vs EPS (TTM) {reference}',
    growthConsistent: 'Revenue {reference} and earnings {value} — same direction',
    debtToEquityLow: 'Debt/equity {value} — below 1.0',
    debtToEquityModerate: 'Debt/equity {value} — below 2.0',
    currentRatio: 'Current ratio {value} — at least 1.0',
    quickRatio: 'Quick ratio {value} — at least 0.8',
    cashCoverage: 'Cash covers {value} of debt — at least 25%',
    fcfPositive: 'Free cash flow {value} — positive',
    roeTen: 'Return on equity {value} — above 10%',
    roeTwenty: 'Return on equity {value} — above 20%',
    roa: 'Return on assets {value} — above 5%',
    operatingMargin: 'Operating margin {value} — above 10%',
    netMargin: 'Net margin {value} — above 10%',
    fcfMargin: 'FCF margin {value} — above 10%',
    yieldOne: 'Dividend yield {value} — at least 1%',
    yieldThree: 'Dividend yield {value} — at least 3%',
    payoutSixty: 'Payout ratio {value} — at most 60%',
    payoutEightyFive: 'Payout ratio {value} — at most 85%',
    payoutFcfCovered: 'Dividends {value} vs free cash flow {reference}',
    sustainableYield: 'Yield {value} at a payout ratio of {reference}',
  },
  analystTitle: 'Analysts',
  analystGated: 'Too few analyst opinions ({count})',
  analystOpinions: '{count} opinions',
  analystLabels: {
    strongBuy: 'Strong Buy',
    buy: 'Buy',
    hold: 'Hold',
    underperform: 'Underperform',
    sell: 'Sell',
  },
  analystCounts:
    '{strongBuy} Strong Buy · {buy} Buy · {hold} Hold · {sell} Sell · {strongSell} Strong Sell',
  analystTarget: 'Mean target {target} ({upside})',
  analystCaveat: 'Consensus is usually already reflected in the price.',
  modelTitle: 'Model value (simplified DCF)',
  modelLine: 'Model value {value} {currency} per share',
  modelAbove: 'Price is {pct} above the model value',
  modelBelow: 'Price is {pct} below the model value',
  modelAssumptions:
    'Assumptions: FCF per share {fcf}, growth {growth} (capped), {years} years, discount rate {discount}, terminal growth {terminal}.',
  modelNegativeFcf: 'Negative free cash flow — no model value.',
  disclaimer:
    'Orientation only, not investment advice. This score summarises publicly available ratios (source: Yahoo Finance, as of below) under fixed, inspectable rules. It is not a buy or sell recommendation and not a promise of success. Prices can fall, and past ratios say nothing about the future.',
  sourceNote: 'Source: Yahoo Finance · {time}',
}
