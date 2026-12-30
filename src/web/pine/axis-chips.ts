import type {
  IChartApiBase,
  ISeriesApi,
  ISeriesPrimitive,
  SeriesAttachedParameter,
  Time,
} from "lightweight-charts"

import { placeTags, type PlacedTag } from "./tag-collision.js"

/**
 * Custom last-value chips for a sub-pane's right price axis. The
 * chart library's native chips centre one per series on its last
 * value and do no collision handling between them, so a study whose
 * plots end near each other (a MACD family: line, signal, histogram,
 * zero line) painted five chips over one another and over the axis
 * ticks. These chips are drawn by a series primitive into the axis
 * strip instead — same values, same series colours — and their
 * vertical placement goes through the tag de-collision rule, so
 * clustered last values fan out into readable, non-overlapping
 * chips. The native chips are switched off for the pane's series
 * (PlotSeriesManager's customAxisChips mode); the main pane keeps
 * the native ones.
 */

export interface AxisChipDatum {
  readonly value: number
  readonly color: string
}

export interface AxisChipsStore {
  chips: readonly AxisChipDatum[]
}

const CHIP_HEIGHT_PX = 16
const CHIP_FONT_PX = 11
const CHIP_INSET_PX = 1
const DARK_TEXT = "#131722"
const LIGHT_TEXT = "#ffffff"

/**
 * Place one pane's chips: each chip wants its centre on its value's
 * coordinate; the tag rule steps overlapping chips apart by whole
 * chip heights and drops one that finds no free slot inside the
 * pane rather than painting it over a neighbour.
 */
export function layoutAxisChips(centers: readonly number[], mediaHeight: number): PlacedTag[] {
  return placeTags(
    centers.map((center) => ({
      left: 0,
      top: center - CHIP_HEIGHT_PX / 2,
      width: 1,
      height: CHIP_HEIGHT_PX,
    })),
    mediaHeight,
  )
}

/** The readable text colour on a series-coloured chip. */
export function chipTextColor(background: string): string {
  const match = /^#([0-9a-fA-F]{6})/.exec(background)
  if (!match) {
    return LIGHT_TEXT
  }
  const packed = Number.parseInt(match[1] as string, 16)
  const r = (packed >> 16) & 0xff
  const g = (packed >> 8) & 0xff
  const b = packed & 0xff
  const luminance = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255
  return luminance > 0.6 ? DARK_TEXT : LIGHT_TEXT
}

interface PrimitiveOwner {
  readonly store: AxisChipsStore
  chart: IChartApiBase<Time> | undefined
  series: ISeriesApi<"Candlestick"> | undefined
  requestUpdate: (() => void) | undefined
}

class AxisChipsRenderer {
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
    if (!chart || !series || store.chips.length === 0) {
      return
    }
    const axisWidth = chart.priceScale("right").width()
    if (axisWidth <= 0) {
      return
    }
    target.useMediaCoordinateSpace(({ context: ctx, mediaSize }) => {
      const centers: number[] = []
      const drawable: AxisChipDatum[] = []
      for (const chip of store.chips) {
        const y = series.priceToCoordinate(chip.value)
        if (y === null) {
          continue
        }
        centers.push(y)
        drawable.push(chip)
      }
      if (drawable.length === 0) {
        return
      }
      const placed = layoutAxisChips(centers, mediaSize.height)
      const left = mediaSize.width - axisWidth + CHIP_INSET_PX
      const width = Math.max(axisWidth - CHIP_INSET_PX * 2, 0)
      const formatter = series.priceFormatter()
      ctx.save()
      ctx.font = `${CHIP_FONT_PX}px sans-serif`
      ctx.textAlign = "center"
      ctx.textBaseline = "middle"
      drawable.forEach((chip, index) => {
        const placement = placed[index]
        if (!placement?.visible) {
          return
        }
        ctx.fillStyle = chip.color
        ctx.beginPath()
        ctx.roundRect(left, placement.top, width, CHIP_HEIGHT_PX, 3)
        ctx.fill()
        ctx.fillStyle = chipTextColor(chip.color)
        ctx.fillText(
          formatter.format(chip.value),
          left + width / 2,
          placement.top + CHIP_HEIGHT_PX / 2 + 0.5,
        )
      })
      ctx.restore()
    })
  }
}

class AxisChipsPaneView {
  private readonly _renderer: AxisChipsRenderer

  constructor(owner: PrimitiveOwner) {
    this._renderer = new AxisChipsRenderer(owner)
  }

  zOrder(): "top" {
    return "top"
  }

  renderer(): AxisChipsRenderer {
    return this._renderer
  }
}

/**
 * One axis-chips primitive for one sub-pane, hosted on the pane's
 * first render series the way the script-graphics primitives are:
 * its price scale is the pane's scale, which is what the chip values
 * convert through.
 */
export class AxisChipsPrimitive implements ISeriesPrimitive {
  private readonly _owner: PrimitiveOwner
  private _paneView: AxisChipsPaneView | undefined

  constructor(store: AxisChipsStore) {
    this._owner = { store, chart: undefined, series: undefined, requestUpdate: undefined }
  }

  attached(param: SeriesAttachedParameter<Time>): void {
    this._owner.chart = param.chart
    this._owner.series = param.series as ISeriesApi<"Candlestick">
    this._owner.requestUpdate = param.requestUpdate
    this._paneView = new AxisChipsPaneView(this._owner)
  }

  detached(): void {
    this._owner.chart = undefined
    this._owner.series = undefined
    this._owner.requestUpdate = undefined
  }

  paneViews(): readonly AxisChipsPaneView[] {
    return this._paneView ? [this._paneView] : []
  }

  updateAllViews(): void {
    // The renderer reads the store at draw time; nothing to precompute.
  }

  requestRedraw(): void {
    this._owner.requestUpdate?.()
  }
}
