#!/usr/bin/env node
// DaChart MCP server (stdio). The tool set is deliberately narrow:
// results and computed series flow in, setup actions steer the open
// chart, and layouts can be created and edited (panes, symbols,
// applied studies). The one deletion exposed here is library scripts,
// which are replaceable working material; layout and result deletion
// stay in the DaChart UI, by design.
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js"
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js"
import { from } from "super-result"
import type { z } from "zod"

import { DaChartClient } from "./api-client.js"
import {
  addDrawingInputSchema,
  addIndicatorInputSchema,
  addWatchlistEntryInputSchema,
  createLayoutInputSchema,
  deleteScriptInputSchema,
  exportChartScreenshotInputSchema,
  getLayoutInputSchema,
  getResultInputSchema,
  listLayoutsInputSchema,
  listResultsInputSchema,
  openChartInputSchema,
  pushResultInputSchema,
  pushSeriesInputSchema,
  removeIndicatorInputSchema,
  saveScriptInputSchema,
  setPaneSymbolInputSchema,
} from "./schemas.js"
import { exportChartScreenshot } from "./screenshot.js"

function okResult(value: unknown): CallToolResult {
  return { content: [{ type: "text", text: JSON.stringify(value, null, 2) }] }
}

function errorResult(error: unknown): CallToolResult {
  const message = error instanceof Error ? error.message : "unknown error"
  return {
    content: [{ type: "text", text: `Error: ${message}` }],
    isError: true,
  }
}

// Every tool call goes through here so an API failure becomes a clean
// MCP error result instead of an unhandled rejection on stdio.
async function run(call: () => Promise<unknown>): Promise<CallToolResult> {
  const result = await from(call())
  return result.ok ? okResult(result.value) : errorResult(result.error)
}

function readConfig(): { baseUrl: string; token: string; webBaseUrl: string } {
  const token = process.env["DACHART_API_TOKEN"]
  if (token === undefined || token === "") {
    throw new Error(
      "DACHART_API_TOKEN is not set. Create a token in DaChart (Results view, MCP access section) and pass it via the environment.",
    )
  }
  return {
    baseUrl: process.env["DACHART_API_BASE"] ?? "http://localhost:8787",
    token,
    webBaseUrl: process.env["DACHART_WEB_BASE"] ?? "http://localhost:5173",
  }
}

async function main(): Promise<void> {
  const config = readConfig()
  const client = new DaChartClient(config.baseUrl, config.token)
  const server = new McpServer({ name: "dachart", version: "0.1.0" })

  server.registerTool(
    "dachart_push_result",
    {
      title: "Push result package",
      description:
        "Store a complete backtest or forward result package in DaChart and show it in the Results view. fidelityLabel (e.g. faithful, proxy:<name>, test fixture) and fillModel (e.g. close-cross, intrabar) are required: a run without them is not comparable and is rejected.",
      inputSchema: pushResultInputSchema,
    },
    async (args: z.infer<typeof pushResultInputSchema>) =>
      run(() => client.post("/api/v1/results", args)),
  )

  server.registerTool(
    "dachart_list_results",
    {
      title: "List result packages",
      description:
        "List stored result packages, newest first, without trades or equity curves. Pass the returned nextCursor back as cursor for the next page.",
      inputSchema: listResultsInputSchema,
    },
    async (args: z.infer<typeof listResultsInputSchema>) =>
      run(() => {
        const params = new URLSearchParams({ limit: String(args.limit) })
        if (args.cursor !== undefined) {
          params.set("cursor", args.cursor)
        }
        return client.get(`/api/v1/results?${params.toString()}`)
      }),
  )

  server.registerTool(
    "dachart_get_result",
    {
      title: "Get result package",
      description:
        "Fetch one full result package by id: metrics, parameters, the complete equity curve and every trade.",
      inputSchema: getResultInputSchema,
    },
    async (args: z.infer<typeof getResultInputSchema>) =>
      run(() => client.get(`/api/v1/results/${encodeURIComponent(args.resultId)}`)),
  )

  server.registerTool(
    "dachart_push_series",
    {
      title: "Push computed series plot",
      description:
        "Push an indicator series exactly as computed by the research engine (timestamps plus line, band and marker values); DaChart renders these values and never recomputes them. placement overlay draws on the price chart, panel gives the plot its own chart. Pass resultId to attach the plot to a stored run.",
      inputSchema: pushSeriesInputSchema,
    },
    async (args: z.infer<typeof pushSeriesInputSchema>) =>
      run(() => client.post("/api/v1/series-plots", args)),
  )

  server.registerTool(
    "dachart_open_chart",
    {
      title: "Open chart on symbol",
      description:
        "Ask the open DaChart UI to switch its active pane to a symbol and timeframe. The intent is stored server-side and applied by the UI within a few seconds; it does not create or change any layout.",
      inputSchema: openChartInputSchema,
    },
    async (args: z.infer<typeof openChartInputSchema>) =>
      run(() => client.post("/api/v1/mcp/open-chart", args)),
  )

  server.registerTool(
    "dachart_add_drawing",
    {
      title: "Add drawing to layout",
      description:
        "Append one drawing (trendline, ray or fib retracement, anchored in time and price) to an existing layout's drawing set. The layout itself is not modified.",
      inputSchema: addDrawingInputSchema,
    },
    async (args: z.infer<typeof addDrawingInputSchema>) =>
      run(() => client.post("/api/v1/mcp/drawings", args)),
  )

  server.registerTool(
    "dachart_add_watchlist_entry",
    {
      title: "Add watchlist entry",
      description: "Add a symbol to the user's DaChart watchlist.",
      inputSchema: addWatchlistEntryInputSchema,
    },
    async (args: z.infer<typeof addWatchlistEntryInputSchema>) =>
      run(() => client.post("/api/v1/mcp/watchlist", args)),
  )

  server.registerTool(
    "dachart_save_script",
    {
      title: "Save script to library",
      description:
        "Save a Pine script source to the user's DaChart script library under a name. Saving under an existing name is rejected; nothing is overwritten.",
      inputSchema: saveScriptInputSchema,
    },
    async (args: z.infer<typeof saveScriptInputSchema>) =>
      run(() => client.post("/api/v1/mcp/scripts", args)),
  )

  server.registerTool(
    "dachart_delete_script",
    {
      title: "Delete script from library",
      description:
        "Delete one script from the user's DaChart script library by its id (see the id in the save response or the library list). An unknown id is an error, never a silent success. Layouts are not touched: a study applied from the script keeps its own stored source and keeps running.",
      inputSchema: deleteScriptInputSchema,
    },
    async (args: z.infer<typeof deleteScriptInputSchema>) =>
      run(async () => {
        await client.delete(`/api/v1/mcp/scripts/${encodeURIComponent(args.scriptId)}`)
        return { deletedScriptId: args.scriptId }
      }),
  )

  server.registerTool(
    "dachart_create_layout",
    {
      title: "Create layout",
      description:
        "Create a chart layout: a name plus 1 to 4 panes, each with a symbol, source (bybit or yahoo) and timeframe, and an optional chartType (candles or heikin-ashi, default candles). Stock (yahoo) panes use the 1d timeframe. Returns the created layout with its id. Layouts cannot be deleted via MCP; deletion stays in the UI.",
      inputSchema: createLayoutInputSchema,
    },
    async (args: z.infer<typeof createLayoutInputSchema>) =>
      run(() => client.post("/api/v1/mcp/layouts", args)),
  )

  server.registerTool(
    "dachart_list_layouts",
    {
      title: "List layouts",
      description:
        "List the user's layouts, newest first, as summaries (id, name, pane count, updated at). Pass the returned nextCursor back as cursor for the next page.",
      inputSchema: listLayoutsInputSchema,
    },
    async (args: z.infer<typeof listLayoutsInputSchema>) =>
      run(() => {
        const params = new URLSearchParams({ limit: String(args.limit) })
        if (args.cursor !== undefined) {
          params.set("cursor", args.cursor)
        }
        return client.get(`/api/v1/mcp/layouts?${params.toString()}`)
      }),
  )

  server.registerTool(
    "dachart_get_layout",
    {
      title: "Get layout detail",
      description:
        "Fetch one full layout: every pane with its symbol, timeframe and chart type, and every study instance applied to it (instance id, name, placement, stored input overrides, and the inputs the script declares with their defaults and current values). A pane carries any number of study instances, each with its own stable instance id.",
      inputSchema: getLayoutInputSchema,
    },
    async (args: z.infer<typeof getLayoutInputSchema>) =>
      run(() => client.get(`/api/v1/mcp/layouts/${encodeURIComponent(args.layoutId)}`)),
  )

  server.registerTool(
    "dachart_add_indicator",
    {
      title: "Add indicator to a layout pane",
      description:
        "Apply a script from the user's library to a pane of a layout, identified by scriptId or exact scriptName (pass exactly one). Optional inputs override the script's declared inputs, keyed by engine input id (see declaredInputs in dachart_get_layout); unknown keys, wrong types, out-of-range numbers and values outside a declared option list are rejected. Placement (overlay or own panel) comes from the script's own declaration. The study is appended as a new instance -- applying never replaces an existing study, and the same script may be applied twice with different inputs. At most 6 non-overlay (panel) studies fit a pane; a further panel study is rejected. The response shows the pane's study instances with their ids, declared inputs and effective values.",
      inputSchema: addIndicatorInputSchema,
    },
    async (args: z.infer<typeof addIndicatorInputSchema>) =>
      run(() => client.post("/api/v1/mcp/layout-studies", args)),
  )

  server.registerTool(
    "dachart_remove_indicator",
    {
      title: "Remove indicator from a layout pane",
      description:
        "Remove one study instance from a layout. studyId is the instance id returned by dachart_get_layout. (Deprecated alias: a purely numeric studyId is read as a pane index and clears that pane's studies, as removal meant when a pane held one study.)",
      inputSchema: removeIndicatorInputSchema,
    },
    async (args: z.infer<typeof removeIndicatorInputSchema>) =>
      run(() => client.post("/api/v1/mcp/layout-studies/remove", args)),
  )

  server.registerTool(
    "dachart_set_pane_symbol",
    {
      title: "Set a layout pane's symbol",
      description:
        "Point one pane of a layout at a new symbol, source and timeframe. The pane's applied study and settings are kept. Stock (yahoo) panes use the 1d timeframe.",
      inputSchema: setPaneSymbolInputSchema,
    },
    async (args: z.infer<typeof setPaneSymbolInputSchema>) =>
      run(() => client.post("/api/v1/mcp/layout-pane-symbol", args)),
  )

  server.registerTool(
    "dachart_export_chart_screenshot",
    {
      title: "Export chart screenshot",
      description:
        "Render a saved layout in a headless browser and save a PNG of its chart area (all panes) to the DaChart exports folder. viewport is a preset: desktop (1280x800) or phone (412x915). filename is an optional bare .png file name; a timestamped default is used otherwise. Returns the absolute path and the image's pixel dimensions. The render uses a throwaway account holding a copy of the layout, so the user's own session and layouts are never touched; the copy is deleted again.",
      inputSchema: exportChartScreenshotInputSchema,
    },
    async (args: z.infer<typeof exportChartScreenshotInputSchema>) =>
      run(() =>
        exportChartScreenshot(
          { apiBaseUrl: config.baseUrl, apiToken: config.token, webBaseUrl: config.webBaseUrl },
          args,
        ),
      ),
  )

  const transport = new StdioServerTransport()
  await server.connect(transport)
  process.stderr.write("dachart-mcp listening on stdio\n")
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : "unknown startup failure"
  process.stderr.write(`dachart-mcp failed to start: ${message}\n`)
  process.exit(1)
})
