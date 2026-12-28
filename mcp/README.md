# DaChart MCP Server

A local stdio MCP server that connects Muse to a running DaChart
instance. It pushes backtest and forward **result packages** and
**computed series plots** into DaChart's Results view, reads them back,
performs a narrow set of chart setup actions, and manages **layouts**:
creating them, reading them, retargeting panes, and applying library
scripts to panes as studies. The one deletion it exposes is library
scripts; layout and result deletion stay in the DaChart UI, by design.

## Setup

1. Start DaChart (API on port 8787 by default).
2. In DaChart, open **Results** (header button, or Menu -> Results on a
   phone) and use the **MCP access** section to create an API token.
   The token is shown exactly once; only its SHA-256 hash is stored
   server-side. Tokens can be revoked in the same section.
3. Build this package once:

   ```bash
   cd ~/workspace/tv-clone/mcp
   npm install
   npm run build
   ```

4. Register the server with your MCP host. For Muse, add to
   `~/.claude.json` (or the project's `.mcp.json`):

   ```json
   {
     "mcpServers": {
       "dachart": {
         "command": "node",
         "args": ["/home/hatch/workspace/tv-clone/mcp/dist/index.js"],
         "env": {
           "DACHART_API_TOKEN": "dct_...",
           "DACHART_API_BASE": "http://localhost:8787"
         }
       }
     }
   }
   ```

## Environment

| Variable            | Required | Default                 | Meaning                                                                 |
| ------------------- | -------- | ----------------------- | ----------------------------------------------------------------------- |
| `DACHART_API_TOKEN` | yes      | --                      | API token created in DaChart (see above).                               |
| `DACHART_API_BASE`  | no       | `http://localhost:8787` | Base URL of the DaChart API.                                            |
| `DACHART_WEB_BASE`  | no       | `http://localhost:5173` | Base URL of the DaChart web app; only the screenshot tool uses it.      |

## Tools

| Tool                          | What it does                                                                                                                                                                                                                                                                                            |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `dachart_push_result`         | Store a full result package: metrics, equity curve, complete trade list, parameters. `fidelityLabel` and `fillModel` are required -- a run without them is rejected.                                                                                                                                    |
| `dachart_list_results`        | List result packages, newest first, without trades/equity. Cursor pagination (`limit`, `cursor`).                                                                                                                                                                                                       |
| `dachart_get_result`          | Fetch one full result package by id.                                                                                                                                                                                                                                                                    |
| `dachart_push_series`         | Push a computed series (timestamps + lines/bands/markers) exactly as the research engine produced it; DaChart renders the values and never recomputes them. `placement` is `overlay` (price chart) or `panel` (own chart); `resultId` attaches the plot to a run.                                       |
| `dachart_open_chart`          | Store an open-chart intent; the open DaChart UI switches its active pane to the symbol/timeframe within a few seconds (it polls). No layout is created or changed.                                                                                                                                      |
| `dachart_add_drawing`         | Append one drawing (trendline, ray, fib; time/price anchors) to an existing layout's drawing set.                                                                                                                                                                                                       |
| `dachart_add_watchlist_entry` | Add a symbol to the watchlist.                                                                                                                                                                                                                                                                          |
| `dachart_save_script`         | Save a Pine source to the script library. Existing names are rejected, never overwritten.                                                                                                                                                                                                               |
| `dachart_delete_script`       | Delete one library script by id. An unknown id is an error. Layouts are not touched: an applied study keeps its own stored source.                                                                                                                                                                      |
| `dachart_create_layout`       | Create a layout: a name plus 1 to 4 panes (symbol, source, timeframe, optional chart type). Returns the created layout with its id.                                                                                                                                                                     |
| `dachart_list_layouts`        | List layouts, newest first, as summaries (id, name, pane count, updated at). Cursor pagination (`limit`, `cursor`).                                                                                                                                                                                     |
| `dachart_get_layout`          | Fetch one full layout: every pane with symbol/timeframe/chart type and every applied study instance (instance id, placement, stored overrides, declared inputs with defaults and current values).                                                                                                       |
| `dachart_add_indicator`       | Apply a library script (by `scriptId` or exact `scriptName`) to a layout pane, with optional input overrides validated against the script's declared inputs. Placement comes from the script's declaration; the study is appended as a new instance, never replacing. At most 6 panel studies per pane. |
| `dachart_remove_indicator`    | Remove one study instance; `studyId` is the instance id from `dachart_get_layout`. (Deprecated alias: a numeric `studyId` is a pane index and clears that pane's studies.)                                                                                                                              |
| `dachart_set_pane_symbol`     | Point one pane of a layout at a new symbol, source and timeframe; the applied study and settings are kept.                                                                                                                                                                                              |
| `dachart_export_chart_screenshot` | Render a saved layout in a headless browser and save a PNG of its chart area (all panes) to `~/workspace/tv-clone/exports/`. `viewport` is `desktop` (1280x800) or `phone` (412x915); `filename` is an optional bare `.png` name. Returns the absolute path and the pixel dimensions. |

API errors come back as clean MCP error results carrying the API's
problem title and detail -- no stack traces.

## Notes and limits

- The same API token also authenticates plain REST reads
  (`GET /api/v1/results`, `/series-plots`, `/layouts`, `/scripts`,
  `/watchlist`, `/layouts/:id/drawings`) for ad-hoc inspection.
- Result deletion (`DELETE /api/v1/results/:id`), layout deletion
  (`DELETE /api/v1/layouts/:id`) and token management require a browser
  session; the API token gets a 401 there on purpose. Script deletion
  is the exception: `DELETE /api/v1/mcp/scripts/:id` accepts the API
  token, because a library script is replaceable working material and
  saving never overwrites, so dead entries need a cleanup path.
- Layout writes go through the same layout state the UI saves, so a
  layout built via MCP opens in the UI identically. A pane holds
  **any number of study instances** (the same script may be applied
  twice with different inputs); each instance has a stable id that
  `dachart_remove_indicator` removes by, and a study's placement --
  overlay or own panel -- comes from the script's own `overlay`
  declaration, never from the caller.
- Input overrides are keyed by engine input id (`input_0`, `input_1`,
  ... in declaration order); `dachart_get_layout` and the
  `dachart_add_indicator` response list each study's declared inputs
  with ids, titles, defaults and current values. Unknown keys, wrong
  types, out-of-range numbers and values outside a declared option
  list are rejected, and an override equal to the default is dropped
  before storing, exactly as a UI run stores it.
- `dachart_add_indicator` resolves scripts from the user's saved
  library only; the editor's built-in sample scripts are client-side
  constants and cannot be referenced until they are saved.
- The 6 stacked sub-pane cap counts non-overlay study instances per
  pane. Placement is known from the script's declaration at compile
  time, so `dachart_add_indicator` enforces the cap at add time (a
  7th panel study is rejected), and the UI enforces the same cap when
  a study is run onto a pane and when a layout's panes are rendered
  (`sub-pane-stack`).
- The input schemas in `src/schemas.ts` mirror the API contract in
  `app/src/shared/results.ts`; the two change together.
- `dachart_export_chart_screenshot` renders with the Playwright
  Chromium build already cached on the machine
  (`~/.cache/ms-playwright`); it never downloads a browser. The web
  UI only speaks session auth, so the tool registers a throwaway
  account, copies the layout (state and drawings) into it through
  the session routes, renders the copy, and deletes the copy again;
  the user's own session and layouts are never touched. The
  throwaway account row stays behind, empty, like the audit accounts
  the UI test passes leave.
- Bands render as their two edge lines: Lightweight Charts has no
  filled-band primitive, and two honest lines beat a faked fill.
