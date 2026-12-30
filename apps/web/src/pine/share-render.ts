import type { PinePoint } from "@dachart/shared/pine.js"
import { type PineCandle } from "@dachart/shared/pine-candle.js"
import { type PineDrawingView } from "@dachart/shared/pine-drawing-view.js"
import { type PineFillView } from "@dachart/shared/pine-fill-view.js"
import { type PineMetaView } from "@dachart/shared/pine-meta-view.js"
import { type PineOpenPositionView } from "@dachart/shared/pine-open-position-view.js"
import { type PineSeriesView } from "@dachart/shared/pine-series-view.js"
import { type PineTableView } from "@dachart/shared/pine-table-view.js"
import { type PineTradeView } from "@dachart/shared/pine-trade-view.js"
import type { PublishedStudy } from "@dachart/shared/share.js"

// The published snapshot is wire data: its types come from the Zod
// schemas, whose optional fields may carry an explicit undefined. The
// chart renderers consume the engine's view types, whose optional
// fields are absent-or-value. This module is the one conversion
// between the two shapes — field by field, dropping undefined
// optionals — so no renderer ever has to trust the wire shape.
export interface RenderStudy {
  readonly meta: PineMetaView | undefined
  readonly series: readonly PineSeriesView[]
  readonly fills: readonly PineFillView[]
  readonly drawings: readonly PineDrawingView[]
  readonly tables: readonly PineTableView[]
  readonly trades: readonly PineTradeView[]
  readonly openPosition: PineOpenPositionView | undefined
  readonly candles: readonly PineCandle[]
}

type WirePoint = PublishedStudy["series"][number]["data"][number]
type WireSeries = PublishedStudy["series"][number]
type WireFill = PublishedStudy["fills"][number]
type WireTable = PublishedStudy["tables"][number]
type WireTrade = PublishedStudy["trades"][number]

function toPoint(point: WirePoint): PinePoint {
  if (point === null) {
    return null
  }
  if ("value" in point) {
    return {
      value: point.value,
      ...(point.color !== undefined ? { color: point.color } : {}),
    }
  }
  if ("open" in point) {
    return {
      open: point.open,
      high: point.high,
      low: point.low,
      close: point.close,
      ...(point.color !== undefined ? { color: point.color } : {}),
    }
  }
  return { color: point.color }
}

function toSeries(view: WireSeries): PineSeriesView {
  return {
    id: view.id,
    title: view.title,
    type: view.type,
    pane: view.pane,
    ...(view.color !== undefined ? { color: view.color } : {}),
    ...(view.style !== undefined ? { style: view.style } : {}),
    ...(view.linewidth !== undefined ? { linewidth: view.linewidth } : {}),
    ...(view.location !== undefined ? { location: view.location } : {}),
    ...(view.text !== undefined ? { text: view.text } : {}),
    ...(view.size !== undefined ? { size: view.size } : {}),
    ...(view.textColor !== undefined ? { textColor: view.textColor } : {}),
    data: view.data.map(toPoint),
  }
}

function toFill(fill: WireFill): PineFillView {
  return {
    plotId1: fill.plotId1,
    plotId2: fill.plotId2,
    color: fill.color,
    title: fill.title,
    ...(fill.colors !== undefined ? { colors: [...fill.colors] } : {}),
  }
}

function toTable(table: WireTable): PineTableView {
  return {
    id: table.id,
    position: table.position,
    columns: table.columns,
    rows: table.rows,
    ...(table.backgroundColor !== undefined ? { backgroundColor: table.backgroundColor } : {}),
    ...(table.borderColor !== undefined ? { borderColor: table.borderColor } : {}),
    ...(table.borderWidth !== undefined ? { borderWidth: table.borderWidth } : {}),
    ...(table.frameColor !== undefined ? { frameColor: table.frameColor } : {}),
    ...(table.frameWidth !== undefined ? { frameWidth: table.frameWidth } : {}),
    ...(table.textColor !== undefined ? { textColor: table.textColor } : {}),
    ...(table.textSize !== undefined ? { textSize: table.textSize } : {}),
    cells: table.cells.map((cell) => ({
      column: cell.column,
      row: cell.row,
      text: cell.text,
      ...(cell.textColor !== undefined ? { textColor: cell.textColor } : {}),
      ...(cell.backgroundColor !== undefined ? { backgroundColor: cell.backgroundColor } : {}),
      ...(cell.textSize !== undefined ? { textSize: cell.textSize } : {}),
      ...(cell.textHAlign !== undefined ? { textHAlign: cell.textHAlign } : {}),
      ...(cell.textVAlign !== undefined ? { textVAlign: cell.textVAlign } : {}),
      ...(cell.tooltip !== undefined ? { tooltip: cell.tooltip } : {}),
      ...(cell.mergedEndColumn !== undefined ? { mergedEndColumn: cell.mergedEndColumn } : {}),
      ...(cell.mergedEndRow !== undefined ? { mergedEndRow: cell.mergedEndRow } : {}),
    })),
  }
}

function toTrade(trade: WireTrade): PineTradeView {
  return {
    id: trade.id,
    ...(trade.entryId !== undefined ? { entryId: trade.entryId } : {}),
    ...(trade.exitId !== undefined ? { exitId: trade.exitId } : {}),
    direction: trade.direction,
    entryTimeMs: trade.entryTimeMs,
    entryPrice: trade.entryPrice,
    exitTimeMs: trade.exitTimeMs,
    exitPrice: trade.exitPrice,
    qty: trade.qty,
    pnl: trade.pnl,
    ...(trade.entryBarIndex !== undefined ? { entryBarIndex: trade.entryBarIndex } : {}),
    ...(trade.exitBarIndex !== undefined ? { exitBarIndex: trade.exitBarIndex } : {}),
  }
}

export function toRenderStudy(study: PublishedStudy): RenderStudy {
  return {
    meta: study.meta,
    series: study.series.map(toSeries),
    fills: study.fills.map(toFill),
    drawings: study.drawings.map((drawing) => ({
      id: drawing.id,
      kind: drawing.kind,
      bar: drawing.bar,
      props: drawing.props,
    })),
    tables: study.tables.map(toTable),
    trades: study.trades.map(toTrade),
    openPosition:
      study.openPosition === undefined
        ? undefined
        : {
            size: study.openPosition.size,
            avgPrice: study.openPosition.avgPrice,
            ...(study.openPosition.entryTimeMs !== undefined
              ? { entryTimeMs: study.openPosition.entryTimeMs }
              : {}),
            ...(study.openPosition.entryPrice !== undefined
              ? { entryPrice: study.openPosition.entryPrice }
              : {}),
          },
    candles: study.candles.map((candle) => ({ ...candle })),
  }
}
