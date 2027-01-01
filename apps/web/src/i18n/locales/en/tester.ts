// en messages for the tester area. Keys are camelCase; the parity test
// (tests/i18n.test.ts) requires both locales to carry identical keys.
export default {
  title: 'Strategy tester',
  togglePanel: 'Toggle strategy tester panel',
  hide: 'Hide',
  show: 'Show',
  views: 'Strategy tester views',
  overview: 'Overview',
  tradesTab: 'List of trades',
  engineNote: 'Engine output for these bars and settings -- visual check only, not a measurement.',
  closedCandlesNote:
    "Closed candles only: signals trigger after their bar closes, and entries and exits fill at the next bar's open. No repainting.",
  closedCandlesShort: 'Closed candles only · No repainting',
  closedCandlesTitle: 'Closed candles only',
  closedCandlesAbout: 'About the execution model',
  closedCandlesClose: 'Close',
  openPosition: 'Open position',
  openPnl: 'Open P&L',
  long: 'Long',
  short: 'Short',
  exportLabel: 'Export tester result',
  density: {
    label: 'Table density',
    comfortable: 'Comfortable',
    compact: 'Compact',
  },
  optimiserView: {
    label: 'Optimiser view',
    control: 'Control Center',
    map: 'Parameter Map',
  },
  exportClose: 'Close export menu',
  exportCsvLabel: 'Export tester result as CSV',
  exportPdfLabel: 'Export tester result as PDF',
  notAvailable: 'not available',
  defaultStrategyName: 'Strategy',
  strategyMenuLabel: 'Strategies on this chart',
  strategyCloseMenu: 'Close strategy menu',
  allHidden:
    'All strategies are hidden. Show one again with the eye in its chart legend to see it here.',
  ratioBasisAnnualised: 'Annualised from per-bar equity returns, at 365.25 days of bars per year.',
  ratioBasisPerBar:
    'Per-bar, from equity returns. The chart timeframe is unknown here, so no annualisation was applied.',
  coverage: {
    line: 'Data: {from} – {to} · {bars} bars',
    shortfall:
      'The source has no earlier bars: this run starts {from}, after the selected range begins.',
  },
  range: {
    help: 'Trades are counted by entry time. The strategy still calculates over the full history before the range, so indicators keep their warm-up; a position opened before the range is not counted.',
    menuLabel: 'Time range',
    closeMenu: 'Close time range menu',
    startLabel: 'Range start date',
    endLabel: 'Range end date',
    presets: {
      all: 'All',
      '1y': '1Y',
      '6m': '6M',
      '3m': '3M',
      '1m': '1M',
      custom: 'Custom',
    },
    errors: {
      pickBothDates: 'Pick both a start and an end date.',
      unreadableDates: 'Those dates could not be read.',
      startAfterEnd: 'Start date is after end date.',
    },
  },
  properties: {
    openLabel: 'Strategy properties',
    title: 'Properties',
    close: 'Close',
    apply: 'Apply & re-run',
    cancel: 'Cancel',
    resetAll: 'Reset to script values',
    resetRow: 'Reset {label} to the script value',
    resetRowShort: 'Reset',
    declaredHint: 'Script: {value}',
    groupTrading: 'Trading',
    groupCosts: 'Costs',
    initialCapital: 'Initial capital',
    orderSize: 'Order size',
    orderSizeValue: 'Order size value',
    qtyFixed: 'Contracts',
    qtyCash: 'Cash amount',
    qtyPercent: '% of equity',
    pyramiding: 'Pyramiding',
    commissionType: 'Commission type',
    commission: 'Commission',
    commissionPercent: '% of order value',
    commissionPerContract: 'Money per contract',
    commissionPerOrder: 'Money per order',
    perContract: 'per contract',
    perOrder: 'per order',
    slippage: 'Slippage',
    ticks: 'ticks',
    riskFreeRate: 'Risk-free rate',
    errors: {
      positive: 'Enter a value above 0.',
      nonNegative: 'Enter 0 or more.',
      integer: 'Enter a whole number.',
      tooLarge: 'That value is too large.',
    },
    disclosureLine:
      'Capital {capital} · Size {size} · Commission {commission} · Slippage {slippage}',
    disclosureNote:
      'This run was measured with: {line}. These are the values the run actually used, including a commission or slippage of zero where the script declares none.',
    fundingNote:
      'Funding is not part of the net profit or the equity curve. It is settled from real exchange funding history, priced off bar closes, and shown separately; where the history does not cover a trade it is reported as not available, never as zero.',
  },
  metrics: {
    netProfit: 'Net profit',
    funding: 'Funding',
    netProfitInclFunding: 'Net profit incl. funding',
    fundingIncludedTitle: 'Included in net profit incl. funding',
    grossProfit: 'Gross profit',
    grossLoss: 'Gross loss',
    profitFactor: 'Profit factor',
    maxDrawdown: 'Max drawdown',
    buyAndHoldReturn: 'Buy & hold return',
    totalClosedTrades: 'Total closed trades',
    percentProfitable: 'Percent profitable',
    winningTrades: 'Winning trades',
    losingTrades: 'Losing trades',
    avgTrade: 'Avg trade',
    avgWinningTrade: 'Avg winning trade',
    avgLosingTrade: 'Avg losing trade',
    avgWinLossRatio: 'Avg win/loss ratio',
    largestWinningTrade: 'Largest winning trade',
    largestLosingTrade: 'Largest losing trade',
    avgBarsInTrade: 'Avg bars in trade',
    avgBarsInWinningTrades: 'Avg bars in winners',
    avgBarsInLosingTrades: 'Avg bars in losers',
    cagr: 'CAGR',
    outperformance: 'Outperformance vs buy & hold',
    sharpeRatio: 'Sharpe ratio',
    sortinoRatio: 'Sortino ratio',
    calmarRatio: 'Calmar ratio',
    sternScore: 'STERN score',
  },
  // One plain explanation per score, opened from the info icon next to
  // its label. Every key under metrics (except fundingIncludedTitle,
  // which is a tooltip, not a score) carries an entry here; a test
  // holds that line.
  metricInfo: {
    openLabel: 'About {label}',
    close: 'Close',
    netProfit:
      'Total profit or loss of all closed trades. Positive means the run made money overall.',
    funding:
      "The funding that settled on this run's positions while they were open, added up over all trades. It is already counted in the net profit incl. funding figure.",
    netProfitInclFunding:
      "Net profit with the settled funding added. This is the run's result once position funding is counted as well.",
    grossProfit:
      'The sum of all winning trades, before losses are taken off. On its own it says nothing about whether the run made money.',
    grossLoss:
      'The sum of all losing trades, shown as a negative number. Together with gross profit it gives the net profit.',
    profitFactor:
      'Gross profit divided by gross loss. Above 1 the wins outweigh the losses; below 1 they do not.',
    maxDrawdown:
      'The largest drop from a peak of the equity curve to a later low, in money and in percent. It shows the worst stretch this run would have put you through.',
    buyAndHoldReturn:
      'What simply buying at the first bar and holding to the last bar would have returned, in percent. The yardstick the strategy has to beat.',
    totalClosedTrades:
      'How many trades the run closed. Very small counts make every other figure here easy to move by chance.',
    percentProfitable:
      'The share of closed trades that ended in profit. A high share can still lose money if the losses are bigger than the wins.',
    winningTrades: 'How many closed trades ended in profit.',
    losingTrades: 'How many closed trades ended in a loss.',
    avgTrade:
      'Net profit divided by the number of closed trades: the average outcome of one trade in this run.',
    avgWinningTrade: 'The average profit of the winning trades.',
    avgLosingTrade: 'The average loss of the losing trades, shown as a negative number.',
    avgWinLossRatio:
      'The average winning trade divided by the average losing trade. Above 1 the average win is bigger than the average loss.',
    largestWinningTrade:
      'The single biggest winning trade. If it comes close to the whole net profit, the result rests on one trade.',
    largestLosingTrade: 'The single biggest losing trade.',
    avgBarsInTrade: 'How many bars a trade stayed open on average, from entry bar to exit bar.',
    avgBarsInWinningTrades: 'How many bars a winning trade stayed open on average.',
    avgBarsInLosingTrades: 'How many bars a losing trade stayed open on average.',
    cagr: "The compound annual growth rate of the run's equity curve over the period it covers: the steady yearly growth that would land on the same end value.",
    outperformance:
      'How far the strategy finished ahead of simply buying and holding, in percentage points and in money. Negative means holding would have done better.',
    sharpeRatio:
      'Return per unit of overall equity swing, from the per-bar equity returns. Higher means the curve rose more steadily; swings in both directions count against it.',
    sortinoRatio:
      'Like the Sharpe ratio, but only downward swings of the equity curve count as risk. Higher means fewer and smaller drops for the return achieved.',
    calmarRatio:
      'Annualised return divided by the maximum drawdown. Higher means more return for the worst drop the run went through; below 0 the run lost money over the period.',
    sternScore:
      'A score from 0 to 100 that combines annualised growth, downside swings and drawdown depth, and trusts the result more as the trade count grows. Higher is better. Below 20 closed trades the score is scaled down by the square root of the count, √(n/20): at 5 trades it counts half, at 10 about 0.71 of its full value.',
  },
  // The STERN dialog's extended part: headings, the legend under the
  // formula and the zero rules. The formula itself is language-neutral
  // math and lives in src/web/stern-formula.ts; the legend keys there
  // (STERN_LEGEND_ENTRIES) and the zero keys (STERN_ZERO_RULE_KEYS)
  // name the entries below.
  sternInfo: {
    formulaTitle: 'The formula',
    legendTitle: 'Symbols and parameters',
    zeroTitle: 'When the score is 0',
    zeroIntro: 'STERN is 0, meaning the run cannot be scored, as soon as one of these holds:',
    legend: {
      n: 'The number of closed trades in the run.',
      pnl: 'The profit or loss of trade i, in money.',
      r: 'The return of trade i, measured against the risk capital.',
      k: "The risk capital: the capital every trade's result is measured against. In DaChart this is the run's starting capital.",
      mar: 'Minimum acceptable return, MAR = 0: every return below 0 counts in full, nothing is forgiven.',
      sigmaDown:
        'Downside deviation: the root-mean-square of the negative returns only, annualised with the square root of 365.',
      cagr: 'Compound annual growth rate: the compounded trade returns, expressed as growth per year.',
      equity: 'The equity after trade t, starting at 1 and compounding every trade return.',
      dd: 'The drawdown after trade t: how far the equity sits below its highest point so far, as a negative fraction.',
      mdd: 'Maximum drawdown: the deepest drawdown of the run, as a positive fraction.',
      ui: 'Ulcer index: the root-mean-square of all drawdowns, so depth and duration count together.',
      penalty:
        'Survival penalty: grows with the drawdown depth and the ulcer index, and divides the raw score.',
      lambda: 'The weight of the ulcer index inside the survival penalty, lambda = 1.0.',
      mddRef:
        'Reference drawdown, mdd_ref = 0.10 (10%): a maximum drawdown of 10% adds exactly 1 to the penalty.',
      uiRef:
        'Reference ulcer index, ui_ref = 0.04 (4%): an ulcer index of 4% adds exactly lambda to the penalty.',
      confidence:
        'Confidence: a sigmoid in the trade count. It is exactly 0.5 at 20 trades and approaches 1 as the count grows.',
      raw: 'The unscaled score, before the log transform bounds it to 0 to 100.',
      periods:
        'Periods per year: 365. Each trade counts as one period, so the annualisation runs over trades, not over calendar time in bars.',
      factor:
        'Trade-count factor: the score counts in full from 20 closed trades up; below that it shrinks toward 0 with the square root of the count, so 5 trades halve it and 10 trades scale it by about 0.71.',
    },
    zero: {
      growth: 'The compounded growth is not positive (CAGR is 0 or negative).',
      downside:
        'The downside deviation is practically zero (below 0.00000001): no losing trade moved the result, so there is no risk to relate the growth to.',
      ruin: 'One single trade loses the whole risk capital or more (1 + r_i is 0 or negative for some trade): ruin.',
      finite:
        'A trade return is not a finite number, or the raw score does not come out finite and positive.',
    },
  },
  trades: {
    number: '#',
    entry: 'Entry',
    side: 'Side',
    signal: 'Signal',
    entryPrice: 'Entry price',
    exit: 'Exit',
    exitPrice: 'Exit price',
    qty: 'Qty',
    pnl: 'P&L',
    returnPct: 'Return',
    cumulativePnl: 'Cum. P&L',
    duration: 'Duration',
    mae: 'MAE',
    mfe: 'MFE',
    excursionNote:
      "MAE and MFE are read from the candles between a trade's entry and exit bars: MAE is how far it ran against you at its worst, MFE how far it ran in your favour at its best, each in money and as a percent of the money tied up at entry. They show the extremes of those bars, not tick-by-tick prices.",
    funding: 'Funding',
    showingLast: 'Showing the last {max} of {total} trades.',
    noTrades: 'No closed trades on these bars.',
    showOnChart: 'Show this trade on the chart',
  },
  split: {
    title: 'Long / short split',
    metric: 'Metric',
    all: 'All',
  },
  monteCarlo: {
    title: 'Monte Carlo simulation',
    methodLabel: 'Method',
    method: {
      permutation: 'Reorder only',
      bootstrap: 'Resample (bootstrap)',
    },
    methodHelp:
      'Reorder only keeps exactly the trades that happened and changes just their sequence: pure ordering risk. Resample draws the sequence with replacement, so the worst trade can land twice and the best one not at all: the wider picture.',
    pathsLabel: 'Simulations',
    ruinLabel: 'Ruin line',
    ruinOption: '−{pct}% of starting equity',
    runButton: 'Run simulation',
    reshuffleButton: 'New shuffle',
    tooFewTrades:
      'Monte Carlo needs at least {min} closed trades to say anything; this result has {count}.',
    blockedNote:
      'Not available for this run: its recorded equity reaches zero or below, so the trades’ sizes relative to the account cannot be read honestly.',
    medianFinal: 'Final equity, median',
    badCaseFinal: 'Final equity, bad case (5th percentile)',
    bestCaseFinal: 'Final equity, good case (95th percentile)',
    recordedFinal: 'Final equity, as recorded',
    maxDrawdownMedian: 'Max drawdown, median',
    maxDrawdownP90: 'Max drawdown, bad case (p90)',
    ruinProbability: 'Risk of ruin',
    ruinDefinition:
      'Ruin means the equity touches −{pct}% of the starting equity at any point. The line is static on the starting equity, the way prop loss limits are written, and is drawn dashed in the chart.',
    note: 'The simulation reshuffles only the trades that actually happened. It shows order effects: no new market data and no forecast. Each trade keeps the size it had relative to the account when it closed.',
    fanLabel: 'Fan chart of the simulated equity paths',
    ruinLineLabel: 'Ruin line',
    seedLine: '{paths} simulations · seed {seed}',
  },
  chart: {
    entry: 'Entry',
    entryWithR: 'Entry {r}R',
    exit: 'Exit',
  },
  wfo: {
    openButton: 'Walk-forward',
    backToTester: 'Back to tester',
    title: 'Walk-forward optimisation',
    deviceNote:
      'Walk-forward runs on your device, in this tab. Keep the tab open; if the device sleeps, the run stops and keeps the folds it finished.',
    notAvailable: 'not available',
    on: 'on',
    off: 'off',
    settingsTitle: 'Run settings',
    helpButtonLabel: 'Show explanation: {label}',
    help: {
      cadence:
        'How often the parameters are re-selected: history is split into sections, the best settings are picked from the data so far and then honestly tested on the next, still unseen section. A shorter cadence re-selects more often but needs more computing time.',
      minTrain:
        'How many months of history must exist before the first test section may start. With too little training data, picking the "best" parameters would be guesswork rather than evidence.',
      score:
        'The metric that ranks parameters during training: the winner of a section is the setting with the best score. STERN penalises few trades; Calmar relates profit to the largest drawdown.',
      validation:
        'Walk-forward tests every setting on data that was not yet known when it was selected. That is the honest test. A single window optimises and scores on the same data; its result almost always looks better than it is.',
      search:
        'How the optimiser explores the parameter space: Bayesian search tries where good values are likely. Grid tests every combination, Random draws samples.',
      budget:
        'How many parameter combinations the search may try per section (fold). More evaluations are more likely to find better values, but take longer.',
      seed: 'Starting value for the random parts of the search. The same seed draws the same samples, so a run can be repeated; a different seed gives a different sample.',
      step: 'The steps in which the optimiser tries the values between min and max. Fibonacci steps grow coarser towards the large values; that saves evaluations on long periods.',
    },
    cadenceLabel: 'Reselection cadence',
    cadence: { week: '1 week', month: '1 month', quarter: '3 months' },
    minTrainLabel: 'Minimum training (months)',
    scoreLabel: 'Selection score',
    gateLabel: 'Fold gate: trade a fold only if its train score is > 0',
    gateHint:
      "With STERN, a train window's score is scaled by √(n/20) below 20 closed trades, so a thin window passes the gate only on a clearly positive score.",
    axesTitle: 'Validation and search',
    presetQuick: 'Quick optimisation',
    presetWalkForward: 'Walk-forward validation',
    presetCustom: 'Custom',
    validationLabel: 'Validation',
    validationWalkForward: 'Walk-forward',
    validationSingle: 'Single window',
    searchLabel: 'Search',
    searchBayesian: 'Bayesian',
    searchGrid: 'Grid',
    searchRandom: 'Random',
    budgetLabel: 'Evaluations per fold',
    seedLabel: 'Seed',
    axesNote:
      'Search finds parameters; only walk-forward validates them. A single-window result is a candidate, not a validation.',
    budgetLineSearch: '{budget} evaluations per fold × {folds} folds = {evaluations} evaluations',
    hardStopBudget:
      'Too many evaluations: {evaluations} (limit {limit}). Lower the per-fold budget before starting.',
    startButtonSingle: 'Start optimisation',
    progressBest: 'Current fold: {trials} trials · best {best}',
    progressBestTrades: 'from {count} closed trades',
    candidateLabel: 'Candidate — searched, not validated',
    candidateNote:
      'One window, no out-of-sample segment: this shows what the search found, not what the parameters earn on data they were not selected on.',
    candidateResultsTitle: 'Single window (candidate)',
    searchRecordTitle: 'Search record',
    validateButton: 'Validate with walk-forward',
    exhaustiveTag: 'exhaustive grid',
    convergenceTitle: 'Search convergence — best train score by evaluation',
    spaceTitle: 'Parameter space',
    inSpace: 'In space',
    valuesLabel: 'Values: {values}',
    minLabel: 'Min',
    maxLabel: 'Max',
    stepLabel: 'Step',
    stepLinear: 'Linear',
    stepFibonacci: 'Fibonacci',
    fixedAtLabel: 'Fixed at {value}',
    categoricalNote:
      'Categorical inputs run with their full option list or stay fixed at one value; a fixed categorical is labelled as one reading in every result.',
    notInSpaceTitle: 'Not in the space',
    booleansTitle: 'Boolean inputs',
    testPairButton: 'Test on/off',
    pairResult: 'On {on} · Off {off} · Δ {delta}',
    pairUnscoreable: "The pair could not be scored with the run's score.",
    budgetLine: '{combinations} combinations × {folds} folds = {evaluations} evaluations',
    estimateAbout: 'Estimate from one probe run on this device: about {time}.',
    softWarning: 'Large space: {evaluations} evaluations. This will take a while on this device.',
    hardStop:
      'Too many evaluations: {evaluations} (limit {limit}). Coarsen the largest dimension ({title}) before starting.',
    coarsenButton: 'Coarsen {title}',
    auditDefaultOutside:
      'The default value of {title} lies outside its range; adjust the range before starting.',
    auditTooManyValues: '{title} would produce {count} values (max {max}).',
    auditNoDimensions: 'Add at least one dimension to the space.',
    autoFitNote: 'Default space reduced to fit the {limit} evaluation budget:',
    autoFitLine: '{title}: {from} → {to} values',
    droppedEmptyLine: '{title} produced no values and was left out of the space.',
    presentationTag: 'presentation',
    multipleTesting:
      'Every combination is another draw from the same lottery. With {count} combinations tried per fold, some will look good on the training window by chance alone. The walk-forward result is the out-of-sample record of the procedure — it is not proof that the winning parameters are right, and a large space makes the training scores less believable, not more.',
    randomnessWarning:
      'This script appears to use randomness; walk-forward results may not reproduce exactly.',
    tooShort:
      'Data window is {span} months; expanding WFO with a {min}-month minimum train needs at least {needed}.',
    probeFailed: 'The strategy could not be run: {message}',
    startButton: 'Start walk-forward',
    progressLine: 'Fold {done} of {total} · {candidates} evaluations done',
    elapsed: 'Elapsed {time}',
    remaining: 'about {time} left',
    cancelButton: 'Cancel',
    closeKeepsJob:
      'Closing this view does not lose the job: its progress is stored on this device and it resumes when you come back.',
    jobsTitle: 'Jobs on this device',
    jobRunning: 'running',
    jobPaused: 'paused',
    jobCancelling: 'cancelled, finishing',
    jobBest: 'best {best}',
    jobResumeButton: 'Resume',
    jobPauseButton: 'Pause',
    jobInstanceBusy: 'A job is already active for this strategy. It is listed under Runs.',
    closeCancelsRun: 'Closing this view cancels the run.',
    applyNote:
      'During this run, every new best configuration is applied to this script’s settings the moment it is found — the settings always carry the best found so far, including if the run is cancelled.',
    applyOverwriteWarning:
      'This script’s settings differ from its defaults. During this run, every new best configuration overwrites your current values the moment it is found — the settings sheet’s “Reset to defaults” restores the script’s declared values.',
    jobBlockedNote:
      'An optimisation job is already running for this script: {job}. One job per script — find or cancel it under the Runs tab.',
    jobLabel: '{title} · {validation} · {search}',
    appliedSearchBest: 'Applied to this script’s settings: the search’s best configuration.',
    appliedSearchBestCancelled:
      'Cancelled — applied to this script’s settings: the best configuration found so far.',
    appliedFinalFold:
      'Applied to this script’s settings: the winning configuration of the final fold (fold {fold}), the current regime’s winner.',
    appliedFinalFoldCancelled:
      'Cancelled — applied to this script’s settings: the winning configuration of the last completed fold (fold {fold}).',
    appliedEarlierFold:
      'Applied to this script’s settings: the winning configuration of fold {fold} — the final fold produced no winner, so that configuration stays.',
    appliedNone:
      'No configuration applied: the final fold produced no winner, so the settings stay as they were.',
    cancelledNoBest:
      'Cancelled before any configuration could be scored — the settings stay as they were.',
    headlineNote:
      'Headline: the stitched out-of-sample record only. Train scores select the parameters; they are not the result.',
    stitchedTitle: 'Walk-forward (stitched out-of-sample)',
    staticTitle: 'Static (defaults), full window',
    foldTableTitle: 'Folds — the reselection record',
    stabilityTitle: 'Parameter stability',
    stabilityLine: '{title}: {entries} · modal value wins {share} of folds',
    disclosureTitle: 'Disclosure',
    exportCsv: 'Export CSV',
    newRunButton: 'Edit space / new run',
    storedTitle: 'Stored on this device',
    storedNote:
      'Results are stored only on this device and are never uploaded. Opening this layout elsewhere shows the summary and offers a local re-run.',
    storedLine: '{date} · {folds} of {total} folds · net {pct}',
    runsTab: 'Runs',
    newTab: 'New',
    runsEmpty: 'No walk-forward runs stored on this device yet. Configure one under New.',
    coverageComplete: 'complete',
    coverageCancelled: 'cancelled',
    colFold: 'Fold',
    colTrainWindow: 'Train window',
    colOosWindow: 'Out-of-sample',
    colWinner: 'Winning parameters',
    colTrainScore: 'Train score (selection)',
    colGate: 'Gate',
    colOosNet: 'OOS net',
    colOosNetPct: 'OOS net %',
    colOosTrades: 'Trades',
    colOosWinRate: 'Win rate',
    colOosDrawdown: 'Max drawdown',
    colOosStern: 'STERN',
    colOosCalmar: 'Calmar',
    colFunding: 'Funding',
    colFlags: 'Flags',
    colMetric: 'Metric',
    colValue: 'Value',
    colDirection: 'Side',
    colEntryTime: 'Entry',
    colEntryPrice: 'Entry price',
    colExitTime: 'Exit',
    colExitPrice: 'Exit price',
    colQty: 'Qty',
    colPnl: 'P&L',
    flagPartial: 'partial',
    flagGateBlocked: 'gate-blocked',
    flagScoreUndefined: 'score-undefined',
    flagFailed: 'failed',
    flagTrainTooShort: 'train-too-short',
    gatePassed: 'passed',
    metricNet: 'Net profit',
    metricNetPct: 'Net profit %',
    metricTrades: 'Closed trades',
    metricWinRate: 'Win rate',
    metricDrawdown: 'Max drawdown',
    metricProfitFactor: 'Profit factor',
    metricStern: 'STERN',
    metricCalmar: 'Calmar',
    metricFunding: 'Funding (total)',
    fundingPartial: 'known for {covered} of {total} folds',
    exportTitle: 'Walk-forward optimisation — export',
    exportClassWf:
      'Class: walk-forward (stitched out-of-sample); the static defaults result follows as its own block.',
    tradesTitle: 'Stitched out-of-sample trades',
    disclosure: {
      strategy: 'Strategy: {title} (script hash {hash})',
      market: 'Symbol: {symbol} · Timeframe: {timeframe} · Source: {source}',
      dataWindow: 'Data window: {window} · {bars} bars',
      method:
        'Mode: expanding · Cadence: {cadence} · Minimum train: {minTrain} months · Score: {score} · Fold gate: {gate}',
      coverage: 'Folds: {measured} measured of {total} · Coverage: {state}',
      dimension: 'In space: {title}: {values}',
      categoricalFixed: 'Categorical fixed: {title} = "{value}" (one reading)',
      inputFixed: 'Fixed: {title} = {value}',
      booleanUntested: 'Boolean fixed at default: {title} (never pair-tested)',
      booleanTested:
        'Boolean pair-tested: {title}: Δ {delta} {score} (fixed at default in this run)',
      properties: 'Properties: {properties}',
      fundingBasis:
        'Funding: real exchange funding history, priced off bar closes, reported per fold. Selection scores exclude funding (engine metrics).',
      boundaries:
        "Folds start flat; trades spanning a fold boundary are excluded; fold sizing follows each fold run's own equity path; train scores use closed trades only, sliced at the fold boundary (no out-of-sample data in any train score).",
      droppedTail:
        'A final out-of-sample window under one day was dropped; the data end above is the effective end.',
      stability:
        'The winner changed in {changed} of {measured} folds; the procedure is re-picking, not settling.',
      device:
        'Device: pool of {pool} workers · probe {probe} ms · wall time {wall} s · engine {engine} · config hash {hash}',
    },
    optimiser: {
      bestTitle: 'Best result so far',
      noBestYet: 'No scored configuration yet.',
      scoreCurveLabel: 'Score progression',
      equityLabel: 'Equity — best set',
      applied: 'Applied ✓',
      applyButton: 'Apply best set',
      applyDisabledRunning:
        'During a run the newest best is applied automatically, so a manual apply would race it.',
      winningParams: 'Winning parameters',
      jobsTitle: 'Jobs',
      thisInstanceJob: 'This strategy',
      mapTitle: 'Parameter Map',
      axisX: 'X axis',
      axisY: 'Y axis',
      swapAxes: 'Swap axes',
      cellDetail: 'Best result from {count} combinations — the other parameters vary.',
      legend: 'Cell value = {metric}, best score per cell',
      observedRange: 'Observed {min} – {max}',
      bestTag: 'BEST',
      cellLabel: '{x} = {xValue}, {y} = {yValue}: {metric} {score}',
      stripLabel: '{x} = {xValue}: {metric} {score}',
      topSetsTitle: 'Top sets',
      allSets: 'Show all trials',
      hideSets: 'Show less',
      scatterTitle: 'Score by parameter value',
      showScatter: 'Show scatter',
      testedLine: '{done} of {total} tested',
      truncatedNote:
        'This run scored more than 2,500 trials; the stored map keeps the top 100 by score.',
      emptyPreTrials:
        'This run was recorded before trial storage existed, so no parameter map can be built from it.',
      emptyNoTrials: 'No trials to map yet. Start a quick search to fill the map.',
      emptyNoDimensions: 'This run varied no parameters, so there is no map.',
      wfoEmpty:
        'The Parameter Map exists only for Quick Search. A walk-forward run searches on different data in every fold, so there is no single map. The fold winners are in the Control Center.',
      guideNote:
        'The Parameter Map is a quick-search view: it draws the trials of one search over one data window. Walk-forward runs search per fold on different data, so no single honest map exists for them.',
      selectedTrial: 'Selected: {params} · {metric} {score}',
      applyTrial: 'Apply this set',
      colParams: 'Parameters',
      colScore: 'Score',
      colTrades: 'Closed trades',
      colProfitFactor: 'Profit factor',
    },
  },
}
