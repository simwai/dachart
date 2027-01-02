import { type PineCandle } from '@dachart/shared/pine-candle.interface.js'
import { type PineDrawingView } from '@dachart/shared/pine-drawing-view.interface.js'
import { type PineFillView } from '@dachart/shared/pine-fill-view.interface.js'
import { type PineMetaView } from '@dachart/shared/pine-meta-view.interface.js'
import { type PineOpenPositionView } from '@dachart/shared/pine-open-position-view.interface.js'
import { type PineSeriesView } from '@dachart/shared/pine-series-view.interface.js'
import { type PineTableView } from '@dachart/shared/pine-table-view.interface.js'
import { type PineTradeView } from '@dachart/shared/pine-trade-view.interface.js'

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
