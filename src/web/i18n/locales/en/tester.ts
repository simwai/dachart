// en messages for the tester area. Keys are camelCase; the parity test
// (tests/i18n.test.ts) requires both locales to carry identical keys.
export default {
  title: "Strategy tester",
  togglePanel: "Toggle strategy tester panel",
  hide: "Hide",
  show: "Show",
  views: "Strategy tester views",
  overview: "Overview",
  tradesTab: "List of trades",
  engineNote: "Engine output for these bars and settings -- visual check only, not a measurement.",
  closedCandlesNote:
    "Closed candles only: signals trigger after their bar closes, and entries and exits fill at the next bar's open. No repainting.",
  closedCandlesShort: "Closed candles only · No repainting",
  closedCandlesTitle: "Closed candles only",
  closedCandlesAbout: "About the execution model",
  closedCandlesClose: "Close",
  openPosition: "Open position",
  long: "Long",
  short: "Short",
  exportLabel: "Export tester result",
  exportClose: "Close export menu",
  exportCsvLabel: "Export tester result as CSV",
  exportPdfLabel: "Export tester result as PDF",
  notAvailable: "not available",
  defaultStrategyName: "Strategy",
  strategyMenuLabel: "Strategies on this chart",
  strategyCloseMenu: "Close strategy menu",
  allHidden:
    "All strategies are hidden. Show one again with the eye in its chart legend to see it here.",
  ratioBasisAnnualised: "Annualised from per-bar equity returns, at 365.25 days of bars per year.",
  ratioBasisPerBar:
    "Per-bar, from equity returns. The chart timeframe is unknown here, so no annualisation was applied.",
  coverage: {
    line: "Data: {from} – {to} · {bars} bars",
    shortfall:
      "The source has no earlier bars: this run starts {from}, after the selected range begins.",
  },
  range: {
    help: "Trades are counted by entry time. The strategy still calculates over the full history before the range, so indicators keep their warm-up; a position opened before the range is not counted.",
    menuLabel: "Time range",
    closeMenu: "Close time range menu",
    startLabel: "Range start date",
    endLabel: "Range end date",
    presets: {
      all: "All",
      "1y": "1Y",
      "6m": "6M",
      "3m": "3M",
      "1m": "1M",
      custom: "Custom",
    },
    errors: {
      pickBothDates: "Pick both a start and an end date.",
      unreadableDates: "Those dates could not be read.",
      startAfterEnd: "Start date is after end date.",
    },
  },
  properties: {
    openLabel: "Strategy properties",
    title: "Properties",
    close: "Close",
    apply: "Apply & re-run",
    cancel: "Cancel",
    resetAll: "Reset to script values",
    resetRow: "Reset {label} to the script value",
    resetRowShort: "Reset",
    declaredHint: "Script: {value}",
    groupTrading: "Trading",
    groupCosts: "Costs",
    initialCapital: "Initial capital",
    orderSize: "Order size",
    orderSizeValue: "Order size value",
    qtyFixed: "Contracts",
    qtyCash: "Cash amount",
    qtyPercent: "% of equity",
    pyramiding: "Pyramiding",
    commissionType: "Commission type",
    commission: "Commission",
    commissionPercent: "% of order value",
    commissionPerContract: "Money per contract",
    commissionPerOrder: "Money per order",
    perContract: "per contract",
    perOrder: "per order",
    slippage: "Slippage",
    ticks: "ticks",
    riskFreeRate: "Risk-free rate",
    errors: {
      positive: "Enter a value above 0.",
      nonNegative: "Enter 0 or more.",
      integer: "Enter a whole number.",
      tooLarge: "That value is too large.",
    },
    disclosureLine:
      "Capital {capital} · Size {size} · Commission {commission} · Slippage {slippage}",
    disclosureNote:
      "This run was measured with: {line}. These are the values the run actually used, including a commission or slippage of zero where the script declares none.",
    fundingNote:
      "Funding is not part of the net profit or the equity curve. It is settled from real exchange funding history, priced off bar closes, and shown separately; where the history does not cover a trade it is reported as not available, never as zero.",
  },
  metrics: {
    netProfit: "Net profit",
    funding: "Funding",
    netProfitInclFunding: "Net profit incl. funding",
    fundingIncludedTitle: "Included in net profit incl. funding",
    grossProfit: "Gross profit",
    grossLoss: "Gross loss",
    profitFactor: "Profit factor",
    maxDrawdown: "Max drawdown",
    buyAndHoldReturn: "Buy & hold return",
    totalClosedTrades: "Total closed trades",
    percentProfitable: "Percent profitable",
    winningTrades: "Winning trades",
    losingTrades: "Losing trades",
    avgTrade: "Avg trade",
    avgWinningTrade: "Avg winning trade",
    avgLosingTrade: "Avg losing trade",
    largestWinningTrade: "Largest winning trade",
    largestLosingTrade: "Largest losing trade",
    avgBarsInTrade: "Avg bars in trade",
    sharpeRatio: "Sharpe ratio",
    sortinoRatio: "Sortino ratio",
    calmarRatio: "Calmar ratio",
    sternScore: "STERN score",
  },
  // One plain explanation per score, opened from the info icon next to
  // its label. Every key under metrics (except fundingIncludedTitle,
  // which is a tooltip, not a score) carries an entry here; a test
  // holds that line.
  metricInfo: {
    openLabel: "About {label}",
    close: "Close",
    netProfit:
      "Total profit or loss of all closed trades. Positive means the run made money overall.",
    funding:
      "The funding that settled on this run's positions while they were open, added up over all trades. It is already counted in the net profit incl. funding figure.",
    netProfitInclFunding:
      "Net profit with the settled funding added. This is the run's result once position funding is counted as well.",
    grossProfit:
      "The sum of all winning trades, before losses are taken off. On its own it says nothing about whether the run made money.",
    grossLoss:
      "The sum of all losing trades, shown as a negative number. Together with gross profit it gives the net profit.",
    profitFactor:
      "Gross profit divided by gross loss. Above 1 the wins outweigh the losses; below 1 they do not.",
    maxDrawdown:
      "The largest drop from a peak of the equity curve to a later low, in money and in percent. It shows the worst stretch this run would have put you through.",
    buyAndHoldReturn:
      "What simply buying at the first bar and holding to the last bar would have returned, in percent. The yardstick the strategy has to beat.",
    totalClosedTrades:
      "How many trades the run closed. Very small counts make every other figure here easy to move by chance.",
    percentProfitable:
      "The share of closed trades that ended in profit. A high share can still lose money if the losses are bigger than the wins.",
    winningTrades: "How many closed trades ended in profit.",
    losingTrades: "How many closed trades ended in a loss.",
    avgTrade:
      "Net profit divided by the number of closed trades: the average outcome of one trade in this run.",
    avgWinningTrade: "The average profit of the winning trades.",
    avgLosingTrade: "The average loss of the losing trades, shown as a negative number.",
    largestWinningTrade:
      "The single biggest winning trade. If it comes close to the whole net profit, the result rests on one trade.",
    largestLosingTrade: "The single biggest losing trade.",
    avgBarsInTrade: "How many bars a trade stayed open on average, from entry bar to exit bar.",
    sharpeRatio:
      "Return per unit of overall equity swing, from the per-bar equity returns. Higher means the curve rose more steadily; swings in both directions count against it.",
    sortinoRatio:
      "Like the Sharpe ratio, but only downward swings of the equity curve count as risk. Higher means fewer and smaller drops for the return achieved.",
    calmarRatio:
      "Annualised return divided by the maximum drawdown. Higher means more return for the worst drop the run went through; below 0 the run lost money over the period.",
    sternScore:
      "A score from 0 to 100 that combines annualised growth, downside swings and drawdown depth, and trusts the result more as the trade count grows. Higher is better. It needs at least 20 closed trades and positive growth; below that it stays 0, which means the run cannot be scored yet.",
  },
  // The STERN dialog's extended part: headings, the legend under the
  // formula and the zero rules. The formula itself is language-neutral
  // math and lives in src/web/stern-formula.ts; the legend keys there
  // (STERN_LEGEND_ENTRIES) and the zero keys (STERN_ZERO_RULE_KEYS)
  // name the entries below.
  sternInfo: {
    formulaTitle: "The formula",
    legendTitle: "Symbols and parameters",
    zeroTitle: "When the score is 0",
    zeroIntro: "STERN is 0, meaning the run cannot be scored, as soon as one of these holds:",
    legend: {
      n: "The number of closed trades in the run.",
      pnl: "The profit or loss of trade i, in money.",
      r: "The return of trade i, measured against the risk capital.",
      k: "The risk capital: the capital every trade's result is measured against. In DaChart this is the run's starting capital.",
      mar: "Minimum acceptable return, MAR = 0: every return below 0 counts in full, nothing is forgiven.",
      sigmaDown:
        "Downside deviation: the root-mean-square of the negative returns only, annualised with the square root of 365.",
      cagr: "Compound annual growth rate: the compounded trade returns, expressed as growth per year.",
      equity: "The equity after trade t, starting at 1 and compounding every trade return.",
      dd: "The drawdown after trade t: how far the equity sits below its highest point so far, as a negative fraction.",
      mdd: "Maximum drawdown: the deepest drawdown of the run, as a positive fraction.",
      ui: "Ulcer index: the root-mean-square of all drawdowns, so depth and duration count together.",
      penalty:
        "Survival penalty: grows with the drawdown depth and the ulcer index, and divides the raw score.",
      lambda: "The weight of the ulcer index inside the survival penalty, lambda = 1.0.",
      mddRef:
        "Reference drawdown, mdd_ref = 0.10 (10%): a maximum drawdown of 10% adds exactly 1 to the penalty.",
      uiRef:
        "Reference ulcer index, ui_ref = 0.04 (4%): an ulcer index of 4% adds exactly lambda to the penalty.",
      confidence:
        "Confidence: a sigmoid in the trade count. It is exactly 0.5 at 20 trades and approaches 1 as the count grows.",
      raw: "The unscaled score, before the log transform bounds it to 0 to 100.",
      periods:
        "Periods per year: 365. Each trade counts as one period, so the annualisation runs over trades, not over calendar time in bars.",
      minTrades:
        "Minimum sample: the formula only applies from 20 closed trades up; below that the score is 0.",
    },
    zero: {
      fewTrades: "Fewer than 20 closed trades (n < 20).",
      growth: "The compounded growth is not positive (CAGR is 0 or negative).",
      downside:
        "The downside deviation is practically zero (below 0.00000001): no losing trade moved the result, so there is no risk to relate the growth to.",
      ruin: "One single trade loses the whole risk capital or more (1 + r_i is 0 or negative for some trade): ruin.",
      finite:
        "A trade return is not a finite number, or the raw score does not come out finite and positive.",
    },
  },
  trades: {
    entry: "Entry",
    side: "Side",
    entryPrice: "Entry price",
    exit: "Exit",
    exitPrice: "Exit price",
    qty: "Qty",
    pnl: "P&L",
    funding: "Funding",
    showingLast: "Showing the last {max} of {total} trades.",
    noTrades: "No closed trades on these bars.",
    showOnChart: "Show this trade on the chart",
  },
  chart: {
    entry: "Entry",
    entryWithR: "Entry {r}R",
    exit: "Exit",
  },
}
