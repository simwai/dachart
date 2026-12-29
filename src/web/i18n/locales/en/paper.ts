// en messages for the paper trading area. Keys are camelCase; the
// parity test (tests/i18n.test.ts) requires both locales to carry
// identical keys.
export default {
  title: "Trading",
  subtitle: "Strategies running on the server, on closed candles",
  closeTooltip: "Close trading",
  mode: {
    paper: "Paper",
    live: "Live",
    liveNote: "Live trading is a later phase. Nothing here can place a real order.",
  },
  guest: {
    ariaLabel: "Paper trading needs an account",
    heading: "Paper trading needs a free account",
    body: "A paper instance runs your strategy on the server around the clock, so it cannot live in this browser the way your charts and layouts do. A free account is where the server keeps it.",
    createAccount: "Create free account",
    logIn: "Log in",
  },
  service: {
    running: "Running on server",
    since: "since",
    instances: "instances",
    active: "active",
  },
  summary: {
    ariaLabel: "All paper instances",
    heading: "All instances",
    equity: "Equity",
    pnl: "P&L",
  },
  create: {
    ariaLabel: "Create a paper instance",
    heading: "New paper instance",
    note: "The strategy runs on the server from the first candle that closes after it starts. Its earlier history is not booked: the record starts empty, with the capital below.",
    script: "Saved strategy",
    noScripts: "No saved strategies yet. Save a strategy in the Pine editor first.",
    symbol: "Symbol",
    source: "Data source",
    timeframe: "Timeframe",
    capital: "Capital",
    commission: "Commission %",
    slippage: "Slippage (ticks)",
    submit: "Create and start",
  },
  card: {
    equity: "Equity",
    pnl: "P&L",
    trades: "trades",
    noPosition: "No open position",
    long: "Long",
    short: "Short",
    fundingUncovered: "Funding data incomplete for part of this record",
    start: "Start",
    pause: "Pause",
    resume: "Resume",
    stop: "Stop",
    remove: "Delete",
    stopConfirm: "Stop this instance for good? Its record stays readable until you delete it.",
  },
  state: {
    running: "Running",
    paused: "Paused",
    stopped: "Stopped",
    error: "Error",
  },
  empty: {
    heading: "No paper instances yet",
    body: "Create one above and its fills, funding and equity will appear here as candles close.",
  },
  disclosure: {
    fills:
      "Fills happen at the next bar's open after a signal, at real market prices, minus the commission and slippage set on the instance.",
    funding:
      "Funding is booked per settlement at the real rate of the instance's data source. Where a settlement's rate cannot be fetched, the record says so instead of showing a zero.",
    nature:
      "Paper trading is a simulation on live prices. A paper record shows what this engine would have booked under these rules; it is not a promise of any live result.",
  },
}
