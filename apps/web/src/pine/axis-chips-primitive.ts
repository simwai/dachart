import { type AxisChipsStore } from './axis-chips-store.interface.js'
import { type AxisChipDatum } from './axis-chip-datum.interface.js'
import {
  CHIP_FONT_PX,
  CHIP_HEIGHT_PX,
  CHIP_INSET_PX,
  chipTextColor,
  layoutAxisChips,
} from './axis-chips.js'
import {
  type IChartApiBase,
  type ISeriesPrimitive,
  type SeriesAttachedParameter,
  type Time,
  type ISeriesApi,
} from 'lightweight-charts'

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
    this._owner.series = param.series as ISeriesApi<'Candlestick'>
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

interface PrimitiveOwner {
  readonly store: AxisChipsStore
  chart: IChartApiBase<Time> | undefined
  series: ISeriesApi<'Candlestick'> | undefined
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
    const axisWidth = chart.priceScale('right').width()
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
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      for (const [index, chip] of drawable.entries()) {
        const placement = placed[index]
        if (!placement?.visible) {
          continue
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
      }
      ctx.restore()
    })
  }
}

class AxisChipsPaneView {
  private readonly _renderer: AxisChipsRenderer

  constructor(owner: PrimitiveOwner) {
    this._renderer = new AxisChipsRenderer(owner)
  }

  zOrder(): 'top' {
    return 'top'
  }

  renderer(): AxisChipsRenderer {
    return this._renderer
  }
}
