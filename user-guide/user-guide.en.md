# DaChart User Guide

What DaChart does, how it executes scripts, and where its limits are.
For the project's own terms (pane, study, share snapshot, fold), see
the glossary in `GLOSSARY.md` at the repository root.

## Getting started

- Open the app and start working. No account is needed: the guest
  workspace keeps your layouts, drawings, scripts and watchlist in
  your browser's local storage, on this device only.
- When you register and sign in for the first time, the guest
  workspace moves into your account. With an account, layouts,
  scripts and the watchlist are stored on the server and restored on
  any device you sign in on.
- An account is required for the parts that live outside your
  browser: server-side alerts, share links, API tokens, script
  grants, paper trading and the MCP connection. Everything else
  works as a guest.
- Every layout edit saves automatically. There is no save button to
  forget.
- The interface is available in English and German.

## Finding a symbol

- Each pane has its own symbol, data source and timeframe. Search
  ranks matches across all sources, so the same ticker on two
  exchanges is two different series.
- Crypto sources built in: Bybit, Binance, Bitget, Gate.io,
  Bitfinex, Kraken, Kraken Futures and OKX. Beyond those, any
  exchange in the CCXT registry can be selected per pane. An
  exchange without a streaming class in CCXT delivers history but
  cannot stream; the stream then answers "not available" for it.
- Stocks come from Yahoo.
- One timeframe ladder serves both: 1m, 3m, 5m, 15m, 30m, 1h, 2h,
  3h, 4h, 6h, 12h, 1d, 1w and 1M. Where a source has no native
  interval for a step, the server aggregates it from the next lower
  native interval. For Yahoo that means 3m is built from 1m bars,
  and 2h, 3h, 4h, 6h and 12h are built from 1h bars.
- History has limits, and they come from the sources. Yahoo reaches
  back about 7 days on 1m, about 60 days on 5m, 15m and 30m, about
  2 years on 1h, and 5 years on 1d, 1w and 1M. An aggregated stock
  series reaches exactly as far back as the native series it is
  built from.
- Scrolling left backfills history; the series stops at the symbol's
  listing start.

## Charts

- A layout holds 1 to 4 panes.
- Chart types: candles, Heikin Ashi and Renko. Renko builds its
  bricks from a box size you set. A brick forms only when the price
  moves by a full box, so a Renko chart is a price series, not a
  time series.
- Indicators are Pine scripts. Apply one from the Pine editor or the
  script library; whether it overlays the price chart or takes its
  own panel comes from the script's own declaration. A study's
  inputs can be changed in its settings, and the same script can be
  applied several times to the same pane.
- The crosshair comes with a data window. A pane's chart can be
  saved as a PNG image.
- The watchlist stores symbol references. It shows no live prices,
  by design: the candle store's freshness rules make per-item
  quotes unreliable, so the watchlist does not pretend to quote.

## Drawings

- Drawing tools: trend line, ray, extended line, horizontal line,
  horizontal ray, vertical line, parallel channel, rectangle, text
  note, Fibonacci retracement, long position, short position and a
  freehand brush.
- The Fibonacci retracement uses the levels 0, 0.236, 0.382, 0.5,
  0.618, 0.786 and 1.
- Drawings are stored per layout, and they are part of what a share
  link shows.

## Bar replay

- Bar replay hides every bar after a point you pick, then steps
  forward one bar at a time, so you can watch a setup form without
  seeing bars that had not closed yet.
- Replay applies to the whole layout: one cutoff is shared by all
  panes.
- Controls: step back, play or pause, step forward, a playback speed
  setting, and a readout of the current bar and how many bars are
  left. The replay bar sits below the chart as its own surface and
  never covers the candles.

## The Pine editor

- Write or paste a script, run it on the active pane, save it to
  your library. A saved script can hold at most 1,000,000 characters
  of source.
- The library ships with sample scripts and a free pack of 16
  scripts: ports of published scripts by their named authors under
  open licences, plus strategy readings written for the pack. No
  pack entry carries a performance claim.
- The editor includes a debugger that steps through a run bar by bar
  and shows the script's variables as they change.
- Scripts run in a web worker in your browser, not on the server.
  The two exceptions are script alerts and paper trading, which the
  server evaluates itself (see Alerts and Paper trading).

## Strategy tester

- Run a strategy and the tester panel shows the equity curve, the
  metric set, the full list of trades and any open position. The
  metrics include net profit, gross profit and gross loss, profit
  factor, maximum drawdown, trade counts and win rate, average
  trade, average and largest winning and losing trades, average bars
  in trade, Sharpe and Sortino ratios, Calmar, STERN, and the buy
  and hold return of the same window.
- The time range selector (presets or a custom range) limits which
  trades are counted, by entry time. The strategy still calculates
  over the full history before the range, so indicators keep their
  warm-up; a position opened before the range is not counted.
- The tester's properties (gear button in the tester header) set the
  run's basis: initial capital, order size (contracts, a cash
  amount, or a percent of equity), pyramiding, commission (percent
  of order value, money per contract, or money per order), slippage
  in ticks, and the risk-free rate. The values a run used are
  printed in the tester's disclosure line and in every export.
- The disclosure line states the capital, size, commission and
  slippage the run actually used, including a commission or slippage
  of zero where the script declares none. A result that ran without
  costs says so.
- Results export as CSV or PDF, with the same disclosure as the
  panel.
- Funding: for the sources that supply a funding history (Bybit,
  Bitget, Gate.io, Bitfinex, Kraken Futures and OKX), the tester
  computes funding from the exchange's actual funding-rate history,
  priced off bar closes (the tester has no mark-price series).
  Funding appears as a per-trade column, a funding total and a
  separate "net profit incl. funding" figure. It is not part of the
  headline net profit or the equity curve, so the two figures can
  differ, and both are labelled. Where the history does not cover a
  trade, the funding figure is shown as not available, never as
  zero. For sources without a funding history, the tester hides the
  funding figures instead of displaying another exchange's rates.
- The tester is a simulation. DaChart has no broker connection and
  never places a real order.

## The STERN score

STERN is the score DaChart selects by. It was defined in the
author's MuZero research project (there it is called the
Survival-Adjusted Return Metric) and ported to DaChart with every
reference parameter at its default. Because no outside source
defines it, here is its exact definition, as DaChart computes it.

STERN runs from -100 to 100, and the sign carries the verdict. A run
that grew scores above zero. A run that lost scores below zero, in
proportion to its worst drawdown. Ruin and corrupt data score the
floor, -100. Every run whose evaluation window spans at least two
calendar days carries a real score; below 20 days the score is
shrunk toward 0 by a day-count factor, so a thin sample cannot reach
either end of the scale on a fluke. No score exists only when there
is nothing to score, as listed below.

Definition change, 31 December 2026: until this date a hard
threshold applied, and every run with fewer than 20 closed trades
scored 0 and showed as not scoreable. The threshold is replaced by
the continuous factor defined below. Every run with 20 or more
trades is numerically identical under both definitions, so earlier
results stay comparable; only the zone below 20 trades changed,
from a cliff to a ramp. Filings and exports computed before the
change used the threshold rule.

Definition change, 2 January 2027: until this date STERN read the
run's trade list, each trade's return against the risk capital,
annualised over the trade count, every trade one of 365 periods of
a year. STERN now reads the run's daily equity path over the
evaluation window instead: the annualisation runs over the window's
calendar days (365.25 per year) and the downside deviation is
computed on the daily returns. Three readings were measured head
to head before the change; the winner of the reference search was
the same under all three, and the window reading is the only one
that reads the account path that actually happened, where the
trade-stream readings compound trade returns on fixed start capital
and scored a grown account deep in negative territory in the
measurement. Scores computed before this change used the trade
basis and are not directly comparable with scores after it; the
trade-based readings remain in the codebase as labelled comparison
arms.

The score reads the run's equity curve over the whole evaluation
window, first bar to last bar, aggregated to UTC calendar days:
each day contributes the return of its closing equity against the
previous day's. Days with no position contribute their flat equity,
a 0% day, so idle time inside the window dilutes the annualised
growth instead of vanishing from the reading. D is the number of
calendar days the window touches, and E_d is the equity at the end
of day d (E_0 is the window's opening equity):

```latex
r_d = \frac{E_d}{E_{d-1}} - 1
\sigma_{\mathrm{down}} = \sqrt{\frac{1}{D}\sum_{d=1}^{D} \min(r_d - \mathrm{MAR},\, 0)^2} \cdot \sqrt{365.25}
\mathrm{CAGR} = \left( \frac{E_D}{E_0} \right)^{365.25/D} - 1
\mathrm{DD}_t = \frac{E_t}{\max_{s \le t} E_s} - 1
\mathrm{MDD} = -\min_{t} \mathrm{DD}_t, \qquad \mathrm{UI} = \sqrt{\frac{1}{D} \sum_{t=1}^{D} \mathrm{DD}_t^{2}}
P = 1 + \frac{\mathrm{MDD}}{0.10} + \lambda \cdot \frac{\mathrm{UI}}{0.04}
C = \frac{1}{1 + e^{-0.1\,(D - 20)}}
\mathrm{raw} = \frac{\mathrm{CAGR}}{\sigma_{\mathrm{down}}} \cdot \frac{1}{P} \cdot C
\mathrm{STERN} = \operatorname{clamp}\left( 20 \cdot \log_{10}(\mathrm{raw} + 1),\; 0,\; 100 \right) \cdot F
\mathrm{STERN} = \operatorname{clamp}\left( -\frac{\mathrm{MDD}}{0.10} \cdot 20 \cdot C,\; -100,\; 0 \right) \quad \text{when } \mathrm{CAGR} \le 0
F = \min\left(1,\; \sqrt{\frac{D}{20}}\right), \qquad \mathrm{STERN}_{\mathrm{final}} = \mathrm{STERN} \cdot F
\mathrm{STERN} = -100 \quad \text{when } 1 + r_d \le 0 \text{ for some day, or an equity value is not finite}
```

In words: the two branch lines give the raw score. While the
compounded growth is positive, the raw score is the annualised
growth (CAGR) divided by the downside deviation, divided again by
the survival penalty P and scaled by the confidence C, mapped onto
0 to 100 with a base-10 logarithm. When the compounded growth is
zero or negative, there is no positive score to scale: the raw
score instead places the run between -100 and 0 by its maximum
drawdown against the 10% reference depth, tempered by the same
confidence. A scale that parked every failure at 0 could not rank
failures against each other; the negative half exists so that it
can.

The final line scales the raw score by the day-count factor
F = min(1, sqrt(D/20)). The factor is 0.50 at 5 days, 0.71 at
10, 0.97 at 19, and 1 from 20 days up. It shrinks both signs
symmetrically: a short losing window moves toward 0 exactly like a
short winning one, because its magnitude is just as uncertain. The
floor cases below stand outside the scaling: ruin and non-finite
data score -100 at any window length.

The symbols and the reference parameters:

- `D`: the number of calendar days in the evaluation window, every
  UTC day from the first bar to the last.
- `E_d`: the equity at the end of day d, the day's last equity
  value. `E_0` is the window's opening equity.
- `r_d`: the return of day d, the day's closing equity against the
  previous day's.
- `MAR = 0`: minimum acceptable return. Every return below 0 counts
  in full, nothing is forgiven.
- `σ_down`: downside deviation, the root-mean-square of the negative
  daily returns only, annualised with the square root of 365.25.
- `CAGR`: compound annual growth rate of the equity over the window:
  its total growth, expressed per year over the window's days.
- `E_t`: the equity at the end of day t.
- `DD_t`: the drawdown on day t: how far the equity sits below its
  highest point so far, as a negative fraction.
- `MDD`: maximum drawdown, the deepest drawdown of the run, as a
  positive fraction.
- `UI`: ulcer index, the root-mean-square of all daily drawdowns, so
  depth and duration count together.
- `P`: survival penalty. It grows with MDD and UI and divides the
  raw score.
- `lambda = 1.0`: the weight of the ulcer index inside the survival
  penalty.
- `mdd_ref = 0.10`: reference drawdown (10%). A maximum drawdown of
  10% adds exactly 1 to the penalty.
- `ui_ref = 0.04`: reference ulcer index (4%). An ulcer index of 4%
  adds exactly lambda to the penalty.
- `C`: confidence, a sigmoid in the day count: exactly 0.5 at 20
  days, approaching 1 as the window grows.
- `raw`: the unscaled score, before the log transform.
- `365.25`: days per year. The annualisation runs over the calendar
  days of the window, not over trades.
- `F`: the day-count factor, min(1, sqrt(D/20)): 0.50 at 5 days,
  0.71 at 10, 0.97 at 19, and 1 from 20 days up.
- `20`: the factor's reference count, in days. It is not a
  threshold: nothing switches at 20, the factor simply reaches 1
  there. (Before 31 December 2026 it was a hard threshold on the
  trade count; see the change notes above.)

No score exists (the run shows as not scoreable) only in these
cases:

- The window touches fewer than two calendar days: there is no
  daily return to read.
- The window's opening equity is not positive, or one of its
  timestamps is not finite: there is no base to form returns
  against.

A run scores exactly 0, without being unscored, when its downside
deviation is practically zero (below 0.00000001: no day closed
lower than the day before, so there is no risk to relate the growth
to), when its compounded growth is not positive and its equity
never drew down, or when its positive raw score does not come out
finite and positive.

STERN is -100, the floor, in these cases, at any window length:

- An equity value is not a finite number: corrupt data counts as a
  failed run, not as an unscored one, so a broken stream cannot
  masquerade as a neutral 0 in a ranking.
- Ruin: one single day ends with the equity at or below zero
  (1 + r_d is 0 or negative for some day).

## Execution model

These rules hold for every script run in DaChart: indicators,
strategies, the debugger, the walk-forward runs, the server-side
script alerts and paper trading.

- **Closed candles only.** A run is fed completed bars; the
  currently forming bar is excluded. Without this, a signal could
  appear and disappear while its bar is still moving, and a result
  would depend on when you happened to look.
- **A signal fills at the next bar's open, at the earliest.** A
  signal computed from bar t can only act on information that exists
  once bar t has closed, so its order fills at bar t+1's open.
  Filling on the signal bar itself would spend information from the
  bar's own close before that close existed.
- **Higher timeframes come from completed candles only.** A
  higher-timeframe value in a run (for example through
  `request.security`) is built from higher-timeframe bars that have
  closed; the still-forming higher-timeframe bar is never read.
  Reading it would leak the future of the current bar into the past.
- **Exit levels are checked on closed candles (close-cross).** A
  stop, take-profit or trailing level counts as hit when a candle
  closes through it, not when a wick touches it inside a forming
  bar. A wick is not a price anyone could have traded at in this
  model, and counting it would punish strategies for moves that
  reversed before the close.
- **Nothing repaints.** A value or signal shown for a bar never
  changes afterwards, because the bar it was computed from never
  changes.
- **The disclosure line is the contract.** Every tester and
  walk-forward result states the execution basis and the cost basis
  the run used. A result that ran with 0% commission and 0 slippage
  says so, in the panel and in the export.

## Pine support and limitations

DaChart runs Pine through the OpenPineScript engine (version 0.2.2)
in your browser. Most indicators and strategies written for
TradingView run as-is, but the execution model above is stricter
than TradingView's defaults, and some TradingView behaviour is not
reproduced.

- **The `strategy()` declaration is the default basis.** Initial
  capital, order size, pyramiding, commission, slippage and the
  risk-free rate come from the script's `strategy()` call unless you
  override them in the tester properties. Overrides apply to that
  layout instance only and never edit the script.
- **Undeclared commission is 0, and undeclared slippage is 0.** If a
  script declares neither, its result contains no trading costs at
  all. The tester properties are where you set realistic values; the
  disclosure line shows what was used either way.
- **Version fallbacks differ.** A script that declares no initial
  capital starts from 100,000 under Pine v2, v3, v4 and v6, and from
  1,000,000 under v5, unless the tester properties set a capital.
- **Funding is not part of the Pine engine.** DaChart computes it
  after the run, from real exchange funding history (see Strategy
  tester).
- **There is no intra-bar recalculation.** DaChart never runs a
  script on the forming bar, so a script that asks for calculation
  on every tick is still calculated on closed bars only.
- **What is supported:** indicators and strategies with inputs,
  plots, fills, labels and tables; `alertcondition` declarations
  (used by script alerts); higher-timeframe requests through
  `request.security`, served from completed candles only; the
  debugger; and, in the tester, the full metric set and CSV/PDF
  export. If a script uses a construct the engine does not
  implement, the run reports an error instead of guessing.

## Walk-forward optimisation

The walk-forward panel opens from the strategy tester: the
Walk-forward button in the tester header, shown when a strategy is
loaded. It answers a different question than a single backtest. Not
"which parameters were best on this window", but "what would the
procedure of re-picking parameters as time passes have produced,
out of sample".

- **Folds.** The data window (the tester range over the pane's
  candles) is split into folds on calendar boundaries in UTC. The
  train window expands: the first fold trains on the first stretch
  and is measured on the next cadence step, the second fold trains
  on everything up to that step, and so on. The reselection cadence
  is 1 week, 1 month (the default) or 3 months. The minimum training
  window defaults to 6 months, and a fold whose train window holds
  fewer than 200 bars is skipped.
- **Selection.** In each fold, every combination in the parameter
  space is run on the train window only. Train scores are computed
  on the series sliced at the fold boundary, never by filtering a
  full run, so no out-of-sample exit can leak into a train score.
  The winner is the combination with the best selection score on the
  train window: STERN (the default) or Calmar.
- **The fold gate.** A fold is traded only if its winning train
  score is above 0. With STERN, a train window with few closed
  trades is shrunk toward 0 by the trade-count factor, so a thin
  window's winner rarely clears the gate on a fluke; the gate itself
  only asks whether the winning train score is above 0.
- **The headline is out-of-sample.** A traded fold is run once on
  its out-of-sample window with the winning parameters. The headline
  result is the stitched out-of-sample record only: the trades of
  all traded folds, in order. Train scores select the parameters;
  they are not the result.
- **What the result shows.** The stitched record with its metrics; a
  static comparison (the script's defaults over the full window);
  the fold table (train window, out-of-sample window, winning
  parameters, train score, gate outcome, and the out-of-sample
  metrics per fold, including STERN, Calmar and funding where
  covered); and a stability line per dimension, naming the value
  that won the most folds and its share.
- **The parameter space.** Numeric inputs get a range with a step,
  linear or Fibonacci; a dimension holds at most 64 values.
  Categorical inputs either run with their full option list or stay
  fixed at one value; a fixed categorical is one reading, and every
  result labels it as such. Boolean inputs can be pair-tested at the
  defaults point before a run (one run on, one run off); the pair
  result is printed in the run's disclosure.
- **The budget.** Evaluations are combinations times folds. Above
  2,500 evaluations the panel warns that the run will take a while;
  above 25,000 it refuses to start and offers to coarsen the largest
  dimension first. If the default space does not fit the budget, the
  panel reduces it and lists which dimensions it shrank.
- **Multiple testing.** Every combination is another draw from the
  same lottery: with many combinations tried per fold, some will
  look good on the training window by chance alone. The walk-forward
  result is the out-of-sample record of the procedure. It is not
  proof that the winning parameters are right, and a larger space
  makes the training scores less believable, not more.
- **Runs live in the tab.** A run executes on your device, in the
  open tab. Keep the tab open: if the device sleeps or the view
  closes, the run stops and keeps the folds it finished.
- **Storage.** Results are stored only on this device (the newest
  20 runs, in the browser's database) and are never uploaded. The
  summary travels with the layout: opening the layout on another
  device shows the summary and offers a local re-run.
- **Export.** A run exports as CSV with its full disclosure: mode,
  cadence, minimum train, score, gate, the space as run, fixed
  inputs and categorical readings, pair-tested booleans, the tester
  properties and the funding basis.
- **Reproducibility.** If the script appears to use randomness, the
  panel warns that results may not reproduce exactly. Otherwise a
  run is deterministic: the same script, data and space give the
  same result, including how ties between equal scores are broken.

## Alerts

- Both alert kinds are evaluated on the server, so they work while
  the app is closed. Both need an account.
- **Price alerts** are one-shot. The server checks them once a
  minute against the last two closed candles and fires the alert
  when the close crosses the level; the alert then switches itself
  off.
- **Script alerts** watch one `alertcondition` declared in a saved
  script. The server re-evaluates them every minute, on closed bars
  only, under the same execution model as every other run. At most
  50 script alerts can be active per account; you can pause or
  delete an alert at any time.
- Delivery is in-app only: DaChart shows triggers in the app and
  keeps a trigger history there. There is no email or push delivery.

## Paper trading

- Paper trading runs one of your saved strategies on the server,
  around the clock, on live prices and closed candles. It needs a
  free account: an instance lives on the server, not in your
  browser.
- An instance is one saved strategy on one symbol, source and
  timeframe, with its own starting capital, commission percent and
  slippage in ticks. Its record starts empty at the moment it
  starts: the strategy's earlier history is not booked.
- Fills happen at the next bar's open after a signal, at real market
  prices, minus the commission and slippage set on the instance.
  Funding is booked per settlement at the real rate of the
  instance's data source. Where a settlement's rate cannot be
  fetched, the record says so instead of showing a zero.
- An instance is running, paused, winding down, stopped, or in an
  error state. Stopping is a wind-down, not a close: the instance
  takes no new entries, trades an open position to its end, and then
  stops for good.
- Inputs and properties can be changed until the instance starts for
  the first time. After that, a change means a new instance.
- The instance page shows equity, the open position, the closed
  trades, the funding settlements and an event log (starts, pauses,
  data gaps, bars replayed after an interruption), and exports its
  trades as CSV.
- Paper trading is a simulation on live prices. A paper record shows
  what this engine would have booked under these rules; it is not a
  promise of any live result. The app also shows a Live mode label,
  but live trading is a later phase: nothing in DaChart can place a
  real order.

## Layouts, sharing and stored results

- **Share links** publish a layout as a public, read-only page.
  Visitors see the results your client computed (series, trades,
  tables, drawings). Script source is never part of a share: the
  share format has no field that could hold it. The server stores
  only the SHA-256 hash of the share token, never the token itself.
- **Grants.** A grant lets another account run one of your scripts
  without seeing its source.
- **Stored results.** Backtest and forward result packages and
  computed series plots can be pushed into the Results view over the
  REST API with an API token, for example by the MCP server. A
  series plot is rendered exactly as produced; DaChart never
  recomputes it. Every result package carries a fidelity label and
  its fill model, so a result always says what it is.
- **The MCP connection** lets an AI assistant work in your
  workspace: open charts, build layouts, add indicators and
  drawings, save scripts, store and read results. It needs an
  account and an API token, created and revoked on the MCP access
  page in the app; that page carries the step-by-step setup. The
  assistant acts only when you ask it to, in your AI app. It cannot
  delete layouts or results, cannot trade, and cannot reach other
  accounts. A token is shown once at creation; only its hash is
  stored, so treat it like a password.

## Stock fundamentals and the stock score

- A stock pane carries a fundamentals panel with the company's key
  figures (among them market capitalisation, price-earnings ratio,
  earnings per share, dividend yield and the next earnings date),
  its insider transactions and its institutional holders, all as
  reported by Yahoo.
- The stock score rates a stock on five dimensions (valuation,
  growth, financial health, profitability, dividend) as a set of
  pass/fail checks against fixed bands over Yahoo's ratios. The
  bands are absolute: Yahoo carries no peer averages, so no check
  pretends to be relative. A check whose input is missing shrinks
  the count instead of failing.
- A company that pays no dividend is not scored on the dividend
  dimension at all. A payout policy is not a quality defect, so the
  dimension stays out of the total.
- The analyst consensus is displayed but never scored, and only when
  at least 5 opinions exist. A simplified discounted-cash-flow
  estimate stands beside the score with its assumptions printed (10
  years, a 9% discount rate, 2.5% terminal growth); it is never
  counted into the score and is not a fair value.
- The score is orientation only. It is not investment advice and not
  a recommendation to buy or sell.

## Your data and privacy

- As a guest, your workspace (layouts, drawings, scripts, watchlist)
  stays in your browser's local storage on this device. Walk-forward
  results also stay on the device that computed them, in the
  browser's database, and are never uploaded.
- With an account, layouts, scripts, the watchlist, alerts, stored
  results and paper instances are kept on the server under your
  account. Your password is stored as an Argon2id hash. The access
  token lives in the app's memory only; a rotating refresh cookie
  restores the session after a reload, and logging out revokes the
  refresh session.
- DaChart measures feature usage with a self-hosted Umami instance.
  The app sends anonymous usage events: that the app opened (as a
  guest or with an account), that a script ran (an indicator or a
  strategy), that a backtest finished (with the trade count in a
  coarse bucket: 0, 1 to 10, 11 to 50, or over 50), that the
  walk-forward panel opened, that a register button was clicked, and
  that a share link was created. The events carry counts and
  categories only: never a symbol, never script source, never
  anything that identifies a user. If the tracker is blocked, the
  app drops the events and works unchanged.

## A note on results

DaChart is charting and testing software. A backtest describes what
a strategy would have done under the execution model and cost basis
stated in its disclosure; it is not a promise about future trading
results, and nothing in DaChart is a recommendation to trade.
