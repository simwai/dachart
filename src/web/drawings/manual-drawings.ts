// Paint only: placement, culling and label level-of-detail live in the
// shared builder (shared/drawing.ts); this file draws the items it gets.
import type {
  IChartApiBase,
  ISeriesApi,
  ISeriesPrimitive,
  SeriesAttachedParameter,
  Time,
} from "lightweight-charts"

import type { DrawingRenderItem } from "../../shared/drawing.js"

import { FONT_FAMILY_BODY } from "../chart-theme"

export interface ManualDrawingStore {
  items: readonly DrawingRenderItem[]
}

const SELECTED_UNDERLAY_COLOR = "rgba(232, 230, 240, 0.55)"
const FIB_LABEL_COLOR = "#8f8c96"
const HANDLE_FILL_COLOR = "#9a8ac6"
const HANDLE_BORDER_COLOR = "#121316"
const HANDLE_SIZE_PX = 7
const PROFIT_ZONE_COLOR = "rgba(63, 185, 80, 0.16)"
const LOSS_ZONE_COLOR = "rgba(248, 81, 73, 0.16)"
const POSITION_LABEL_BG = "rgba(18, 19, 22, 0.88)"
const POSITION_LABEL_COLOR = "#e8e6f0"

interface PrimitiveOwner {
  readonly store: ManualDrawingStore
  chart: IChartApiBase<Time> | undefined
  series: ISeriesApi<"Candlestick"> | undefined
  requestUpdate: (() => void) | undefined
}

class ManualDrawingsRenderer {
  private readonly _owner: PrimitiveOwner

  constructor(owner: PrimitiveOwner) {
    this._owner = owner
  }

  draw(target: {
    useMediaCoordinateSpace: (
      callback: (scope: {
        context: CanvasRenderingContext2D
        mediaSize: { width: number; height: number }
      }) => void,
    ) => void
  }): void {
    const { chart, series, store } = this._owner
    if (!chart || !series) {
      return
    }
    target.useMediaCoordinateSpace(({ context: ctx }) => {
      ctx.save()
      for (const item of store.items) {
        if (item.kind === "zone") {
          ctx.fillStyle = item.tone === "profit" ? PROFIT_ZONE_COLOR : LOSS_ZONE_COLOR
          ctx.fillRect(
            Math.min(item.x1, item.x2),
            Math.min(item.y1, item.y2),
            Math.abs(item.x2 - item.x1),
            Math.abs(item.y2 - item.y1),
          )
        } else if (item.kind === "position-label") {
          ctx.font = `11px ${FONT_FAMILY_BODY}`
          const width = ctx.measureText(item.text).width + 8
          ctx.fillStyle = POSITION_LABEL_BG
          ctx.beginPath()
          ctx.roundRect(item.x, item.y - 8, width, 15, 3)
          ctx.fill()
          ctx.fillStyle = POSITION_LABEL_COLOR
          ctx.textAlign = "left"
          ctx.textBaseline = "middle"
          ctx.fillText(item.text, item.x + 4, item.y)
        } else if (item.kind === "polygon") {
          const [first, ...rest] = item.points
          if (first) {
            ctx.fillStyle = item.fillColor
            ctx.beginPath()
            ctx.moveTo(first.x, first.y)
            for (const point of rest) {
              ctx.lineTo(point.x, point.y)
            }
            ctx.closePath()
            ctx.fill()
          }
        } else if (item.kind === "text-label") {
          ctx.font = `12px ${FONT_FAMILY_BODY}`
          const width = ctx.measureText(item.text).width + 12
          ctx.fillStyle = POSITION_LABEL_BG
          ctx.beginPath()
          ctx.roundRect(item.x - 2, item.y - 10, width, 20, 4)
          ctx.fill()
          ctx.fillStyle = item.color
          ctx.textAlign = "left"
          ctx.textBaseline = "middle"
          ctx.fillText(item.text, item.x + 4, item.y + 1)
        } else if (item.kind === "segment") {
          if (item.selected) {
            ctx.strokeStyle = SELECTED_UNDERLAY_COLOR
            ctx.lineWidth = 4.5
            ctx.beginPath()
            ctx.moveTo(item.x1, item.y1)
            ctx.lineTo(item.x2, item.y2)
            ctx.stroke()
          }
          ctx.strokeStyle = item.color
          ctx.lineWidth = item.widthPx
          ctx.setLineDash(
            item.lineStyle === "dashed" ? [6, 4] : item.lineStyle === "dotted" ? [2, 3] : [],
          )
          ctx.beginPath()
          ctx.moveTo(item.x1, item.y1)
          ctx.lineTo(item.x2, item.y2)
          ctx.stroke()
          ctx.setLineDash([])
        } else if (item.kind === "fib-label") {
          ctx.font = `11px ${FONT_FAMILY_BODY}`
          ctx.fillStyle = FIB_LABEL_COLOR
          ctx.textAlign = "left"
          ctx.textBaseline = "middle"
          ctx.fillText(item.text, item.x + 4, item.y)
        } else {
          const half = HANDLE_SIZE_PX / 2
          ctx.fillStyle = HANDLE_FILL_COLOR
          ctx.fillRect(item.x - half, item.y - half, HANDLE_SIZE_PX, HANDLE_SIZE_PX)
          ctx.strokeStyle = HANDLE_BORDER_COLOR
          ctx.lineWidth = 1
          ctx.strokeRect(item.x - half, item.y - half, HANDLE_SIZE_PX, HANDLE_SIZE_PX)
        }
      }
      ctx.restore()
    })
  }
}

class ManualDrawingsPaneView {
  private readonly _renderer: ManualDrawingsRenderer

  constructor(owner: PrimitiveOwner) {
    this._renderer = new ManualDrawingsRenderer(owner)
  }

  zOrder(): "top" {
    return "top"
  }

  renderer(): ManualDrawingsRenderer {
    return this._renderer
  }
}

export class ManualDrawingsPrimitive implements ISeriesPrimitive {
  private readonly _owner: PrimitiveOwner
  private _paneView: ManualDrawingsPaneView | undefined

  constructor(store: ManualDrawingStore) {
    this._owner = { store, chart: undefined, series: undefined, requestUpdate: undefined }
  }

  attached(param: SeriesAttachedParameter<Time>): void {
    this._owner.chart = param.chart
    this._owner.series = param.series as ISeriesApi<"Candlestick">
    this._owner.requestUpdate = param.requestUpdate
    this._paneView = new ManualDrawingsPaneView(this._owner)
  }

  detached(): void {
    this._owner.chart = undefined
    this._owner.series = undefined
    this._owner.requestUpdate = undefined
  }

  paneViews(): readonly ManualDrawingsPaneView[] {
    return this._paneView ? [this._paneView] : []
  }

  updateAllViews(): void {
    // The renderer reads the store at draw time; nothing to precompute.
  }

  requestRedraw(): void {
    this._owner.requestUpdate?.()
  }
}
