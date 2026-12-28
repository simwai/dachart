// These schemas mirror the DaChart API contract in
// app/src/shared/results.ts and app/src/shared/drawing.ts. The MCP
// package is a separate build, so the contract is restated here rather
// than imported across the package boundary; when the API contract
// changes, this file changes in the same commit.
import { z } from "zod";
const SYMBOL_ID_PATTERN = /^[A-Z0-9.]{1,15}$/;
const COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;
export const candleSourceSchema = z.enum(["bybit", "yahoo"]);
export const resultTradeSchema = z.object({
    id: z.string().max(64).optional(),
    symbolId: z.string().regex(SYMBOL_ID_PATTERN),
    direction: z.enum(["long", "short"]),
    entryTimeMs: z.number().int().min(0),
    exitTimeMs: z.number().int().min(0),
    entryPrice: z.number(),
    exitPrice: z.number(),
    size: z.number().optional(),
    rMultiple: z.number().optional(),
    pnlCents: z.number().int().optional(),
    exitReason: z.string().max(60).optional(),
});
export const resultMetricsSchema = z.looseObject({
    trades: z.number().optional(),
    wins: z.number().optional(),
    losses: z.number().optional(),
    winRatePct: z.number().optional(),
    avgR: z.number().optional(),
    totalR: z.number().optional(),
    maxDrawdownR: z.number().optional(),
    calmar: z.number().optional(),
    profitFactor: z.number().optional(),
    medianR: z.number().optional(),
    avgRExTop5: z.number().optional(),
    top5SharePct: z.number().optional(),
    medianHoldBars: z.number().optional(),
    totalCostSharePct: z.number().optional(),
    netAvgRAt2xCosts: z.number().optional(),
});
export const equityPointSchema = z.object({
    timeMs: z.number().int().min(0),
    value: z.number(),
});
export const pushResultInputSchema = z.object({
    title: z.string().min(1).max(120),
    strategyName: z.string().min(1).max(120),
    symbolId: z.string().regex(SYMBOL_ID_PATTERN),
    source: candleSourceSchema,
    timeframe: z.string().min(1).max(8),
    fidelityLabel: z.string().min(1).max(120),
    fillModel: z.string().min(1).max(60),
    runKind: z.enum(["backtest", "forward", "test"]).default("backtest"),
    parameters: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).default({}),
    metrics: resultMetricsSchema,
    equityUnit: z.enum(["R", "cents"]).default("R"),
    equityCurve: z.array(equityPointSchema).max(20_000).default([]),
    trades: z.array(resultTradeSchema).max(5_000).default([]),
});
export const listResultsInputSchema = z.object({
    limit: z.number().int().min(1).max(200).default(50),
    cursor: z.string().optional(),
});
export const getResultInputSchema = z.object({
    resultId: z.string().min(1),
});
export const seriesPointSchema = z.object({
    timeMs: z.number().int().min(0),
    value: z.number().nullable(),
});
export const pushSeriesInputSchema = z.object({
    title: z.string().min(1).max(120),
    symbolId: z.string().regex(SYMBOL_ID_PATTERN),
    source: candleSourceSchema,
    timeframe: z.string().min(1).max(8),
    placement: z.enum(["overlay", "panel"]).default("overlay"),
    resultId: z.string().optional(),
    lines: z
        .array(z.object({
        name: z.string().min(1).max(80),
        color: z.string().regex(COLOR_PATTERN).optional(),
        points: z.array(seriesPointSchema).min(1).max(20_000),
    }))
        .max(20)
        .default([]),
    bands: z
        .array(z.object({
        name: z.string().min(1).max(80),
        color: z.string().regex(COLOR_PATTERN).optional(),
        upper: z.array(seriesPointSchema).min(1).max(20_000),
        lower: z.array(seriesPointSchema).min(1).max(20_000),
    }))
        .max(10)
        .default([]),
    markers: z
        .array(z.object({
        timeMs: z.number().int().min(0),
        value: z.number().optional(),
        text: z.string().max(40).optional(),
        color: z.string().regex(COLOR_PATTERN).optional(),
        position: z.enum(["above", "below", "in"]).default("above"),
    }))
        .max(2_000)
        .default([]),
});
export const openChartInputSchema = z.object({
    symbolId: z.string().regex(SYMBOL_ID_PATTERN),
    source: candleSourceSchema,
    timeframe: z.string().min(1).max(8),
});
export const drawingAnchorSchema = z.object({
    timeMs: z.number().int().min(0),
    price: z.number(),
});
export const addDrawingInputSchema = z.object({
    layoutId: z.string().min(1),
    drawing: z.object({
        id: z.string().min(1).max(64),
        paneIndex: z.number().int().min(0).max(3),
        kind: z.enum(["trendline", "ray", "fib"]),
        anchors: z.tuple([drawingAnchorSchema, drawingAnchorSchema]),
        color: z.string().regex(COLOR_PATTERN),
    }),
});
export const addWatchlistEntryInputSchema = z.object({
    symbolId: z.string().regex(SYMBOL_ID_PATTERN),
    source: candleSourceSchema,
});
export const saveScriptInputSchema = z.object({
    name: z.string().min(1).max(60),
    source: z.string().min(1).max(1_000_000),
});
export const deleteScriptInputSchema = z.object({
    scriptId: z.string().min(1),
});
// Layout management mirrors the layout contract in
// app/src/shared/results.ts and app/src/shared/layout.ts: a layout is
// a name plus up to 4 panes, and a pane carries any number of applied
// study instances, each identified by its instance id.
export const layoutPaneSpecSchema = z.object({
    symbolId: z.string().regex(SYMBOL_ID_PATTERN),
    source: candleSourceSchema,
    timeframe: z.string().min(1).max(8),
    chartType: z.enum(["candles", "heikin-ashi"]).default("candles"),
});
export const createLayoutInputSchema = z.object({
    name: z.string().min(1).max(60),
    panes: z.array(layoutPaneSpecSchema).min(1).max(4),
});
export const listLayoutsInputSchema = z.object({
    limit: z.number().int().min(1).max(200).default(50),
    cursor: z.string().optional(),
});
export const getLayoutInputSchema = z.object({
    layoutId: z.string().min(1),
});
export const addIndicatorInputSchema = z.object({
    layoutId: z.string().min(1),
    paneIndex: z.number().int().min(0).max(3),
    scriptId: z.string().min(1).optional(),
    scriptName: z.string().min(1).max(60).optional(),
    inputs: z.record(z.string(), z.union([z.number(), z.string(), z.boolean()])).optional(),
});
export const removeIndicatorInputSchema = z.object({
    layoutId: z.string().min(1),
    studyId: z.string().min(1),
});
export const setPaneSymbolInputSchema = z.object({
    layoutId: z.string().min(1),
    paneIndex: z.number().int().min(0).max(3),
    symbolId: z.string().regex(SYMBOL_ID_PATTERN),
    source: candleSourceSchema,
    timeframe: z.string().min(1).max(8),
});
// A screenshot filename is a bare file name, never a path: the tool
// owns the output directory, so separators and parent references are
// rejected here instead of sanitised later.
const SCREENSHOT_FILENAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]*\.png$/;
export const exportChartScreenshotInputSchema = z.object({
    layoutId: z.string().min(1),
    viewport: z.enum(["desktop", "phone"]).default("desktop"),
    filename: z.string().regex(SCREENSHOT_FILENAME_PATTERN).optional(),
});
