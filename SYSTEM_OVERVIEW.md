# SYSTEM_OVERVIEW

What DaChart is, in one document: the product, the moving parts, and
the limits that follow from how it is built. How to use each feature
is the [user guide](user-guide/user-guide.en.md); how the code is
organised is [ARCHITECTURE](ARCHITECTURE.md).

## 1. Purpose

DaChart is a charting and strategy-testing workstation for people
who work with Pine scripts. It exists so a trader can chart a
symbol, run an indicator or strategy, and read the result under an
execution model that does not flatter the strategy: closed candles
only, fills at the next bar's open, exit levels on candle closes,
real funding history, and the run's cost basis printed on the
result. It is free software (AGPL-3.0), runs in the browser, and
works without an account.

## 2. What a user gets

- **Charts.** Layouts of 1 to 4 panes; candles, Heikin Ashi and
  Renko; 13 drawing tools; bar replay; a watchlist; share links that
  publish a layout read-only.
- **Market data.** Crypto from Bybit, seven further built-in
  exchanges, and the CCXT registry on demand; stocks from Yahoo. One
  14-step timeframe ladder (1m to 1M) for both, with server-side
  aggregation where a source has no native interval.
- **Pine.** An editor with a bar-by-bar debugger. Indicators and
  strategies run through the OpenPineScript engine in a browser
  worker. A free pack of 16 scripts (author ports under open
  licences, plus pack strategy readings) and sample scripts ship
  with the library.
- **Strategy tester.** The full metric set (among others profit
  factor, Calmar and the STERN score), the trade list, CSV/PDF
  export, and a disclosure line stating the exact basis of every
  run.
- **Walk-forward optimisation.** Expanding calendar folds, per-fold
  reselection over a declared parameter space, a fold gate, and a
  headline that is the stitched out-of-sample record only. Runs
  execute and stay on the user's device.
- **Alerts.** One-shot price alerts and script alerts on declared
  `alertcondition`s, evaluated on the server every minute on closed
  bars. Delivery is in-app only.
- **Paper trading.** Saved strategies running on a server service
  around the clock, on live prices, with per-instance capital,
  commission and slippage, real funding settlements, and a
  wind-down stop semantic. Simulation only; there is no live
  trading.
- **Stocks.** A fundamentals panel (key figures, insider
  transactions, institutional holders) and a stock score over five
  fundamental dimensions, both from Yahoo data, with their rules
  printed next to the numbers.
- **Accounts and guests.** Guests keep everything in the browser and
  migrate into an account on first sign-in. Accounts add the
  server-side features, script grants, API tokens and the MCP
  connection for AI assistants.
- **Interface language.** English and German.

## 3. The moving parts

- **The web app** (the browser) renders the charts and runs every
  Pine script locally in a worker: indicators, strategies, the
  debugger, the tester and walk-forward runs. A result a visitor
  sees was computed on their own machine.
- **The API server** serves market data (normalised into one frozen
  candle format and cached), keeps account workspaces, evaluates
  the alerts, hosts share pages, and carries the MCP action routes.
- **The paper service** is a second server process with its own
  database. It runs paper instances candle by candle as live bars
  close.
- **Upstream sources** are the exchanges (through CCXT, with
  dedicated Bybit and Binance public-data adapters) and Yahoo for
  stocks and fundamentals. DaChart stores candles, not ticks.
- **Umami** (self-hosted) counts page views and a small set of
  anonymous usage events. No symbol, script or identity is in them.

## 4. The execution model, in one paragraph

Every script run is fed completed bars only. A signal fills at the
next bar's open at the earliest; higher-timeframe values come from
completed higher-timeframe bars; a stop, target or trailing level
counts as hit when a candle closes through it. Nothing repaints.
Funding, where a source supplies the history, is computed from the
real rates and shown separately from the headline profit. The full
rules and their reasons are in the user guide's Execution model
section; where they are enforced in code is
[documented for developers](docs/dev/03-closed-candle-implementation.md).

## 5. Data ownership

A guest's workspace never leaves the browser. An account's layouts,
scripts, watchlist, alerts, stored results and paper instances live
on the server under that account. Script source leaves the owner's
client in exactly one form: never. Share pages carry run outputs
(series, trades, tables, drawings), and the share format has no
field that could hold source. Walk-forward results never leave the
device that computed them; only their summary travels with a layout.

## 6. Honest limits

- No broker connection, no order placement, no live trading.
- Alert delivery is in-app only: no email, no push.
- Pine support is the OpenPineScript subset; a construct the engine
  does not implement fails the run with an error instead of being
  approximated.
- History depth and availability are the upstream sources' limits,
  not DaChart's choice; funding exists only for the six sources that
  supply it.
- The browser's live stream does not auto-reconnect; a dropped
  socket shows the stream as closed until the view reloads.
- A backtest is a statement about a model and a cost basis, printed
  on the result. It is not a promise about future trading, and
  DaChart makes no recommendation to trade.
