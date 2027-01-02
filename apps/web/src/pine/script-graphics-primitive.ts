import type {
  IChartApiBase,
  ISeriesApi,
  ISeriesPrimitive,
  SeriesAttachedParameter,
  Time,
} from 'lightweight-charts'

import { FONT_FAMILY_BODY } from '../utils/chart/chart-theme'
import {
  GLYPH_CIRCLE_RADIUS_PX,
  GLYPH_GAP_PX,
  GLYPH_HEIGHT_PX,
  GLYPH_WIDTH_PX,
  TAG_GAP_PX,
  labelTopAtAnchor,
} from './script-graphics.js'
import { type GraphicsStore } from './graphics-store.interface.js'
import { placeMarkerParts, placeTags } from './tag-collision.js'
import { type MarkerParts } from './marker-parts.interface.js'
import { type TagBox } from './tag-box.interface.js'

/** Greedy word wrap for box text the script marked wrappable. */
function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  lines: readonly string[],
  maxWidth: number,
): string[] {
  const wrapped: string[] = []
  for (const line of lines) {
    let current = ''
    for (const word of line.split(' ')) {
      const candidate = current === '' ? word : `${current} ${word}`
      if (current !== '' && ctx.measureText(candidate).width > maxWidth) {
        wrapped.push(current)
        current = word
      } else {
        current = candidate
      }
    }
    wrapped.push(current)
  }
  return wrapped
}

interface PrimitiveOwner {
  readonly store: GraphicsStore
  chart: IChartApiBase | undefined
  series: ISeriesApi<'Candlestick'> | undefined
  requestUpdate: (() => void) | undefined
}

class GraphicsRenderer {
  private readonly _owner: PrimitiveOwner
  private readonly _layer: 'bottom' | 'top'

  constructor(owner: PrimitiveOwner, layer: 'bottom' | 'top') {
    this._owner = owner
    this._layer = layer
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
    const timeScale = chart.timeScale()
    target.useMediaCoordinateSpace(({ context: ctx, mediaSize }) => {
      const toX = (time: number): number | null => timeScale.timeToCoordinate(time as Time)
      const toY = (price: number): number | null => series.priceToCoordinate(price)
      // The media space IS the plot area: the chart library sizes
      // each pane to the widget minus its price axes, so the pane's
      // own edges are the plot edges and the axis labels live on a
      // separate canvas past them. Subtracting an axis width here
      // shrinks the plot a second time, and the tag clamp then drags
      // a tag that far off its glyph whenever the glyph sits within
      // one axis width of the right edge -- the glyph paints at its
      // bar, the tag at the false edge (the 2026-12-30 phone
      // screenshot: both December "Short" tags clamped ~45px left of
      // their fills). Tag boxes clamp to the pane's edges instead.
      const plotLeft = 0
      const plotRight = mediaSize.width
      const clampTagLeft = (centerX: number, width: number): number =>
        Math.min(Math.max(centerX - width / 2, plotLeft), Math.max(plotRight - width, plotLeft))
      // Bar pitch (fill strokes and bands are one bar wide) from the
      // first two bar times; falls back to a thin stroke when unknown.
      let pitch = 3
      const [t0, t1] = store.barTimesSec
      if (t0 !== undefined && t1 !== undefined) {
        const x0 = toX(t0)
        const x1 = toX(t1)
        if (x0 !== null && x1 !== null && x1 > x0) {
          pitch = x1 - x0
        }
      }
      ctx.save()
      // Plotshape tags are collected during the pass and painted
      // after it, once placeTags has de-collided their boxes; Pine
      // drawing labels paint in place at their anchors instead, and
      // everything else paints in place too. Trade markers collect
      // the same way, but place under the locked-glyph rule: the
      // glyph is exempt from placement, only its tag is placed,
      // stepping outward until it finds a slot (placeMarkerParts).
      const tagJobs: Array<{ box: TagBox; paint: (top: number) => void }> = []
      const markerJobs: Array<{
        parts: MarkerParts
        paint: (glyphOffsetPx: number, tagOffsetPx: number, showTag: boolean) => void
      }> = []
      for (const item of store.items) {
        if (this._layer === 'bottom' && item.kind !== 'band' && item.kind !== 'fill') {
          continue
        }
        if (this._layer === 'top' && (item.kind === 'band' || item.kind === 'fill')) {
          continue
        }
        if (item.kind === 'band') {
          const x = toX(item.time)
          if (x === null || x < -50 || x > mediaSize.width + 50) {
            continue
          }
          ctx.fillStyle = item.color
          ctx.fillRect(x - pitch / 2, 0, Math.max(pitch, 1), mediaSize.height)
        } else if (item.kind === 'fill') {
          const x = toX(item.time)
          const y1 = toY(item.price1)
          const y2 = toY(item.price2)
          if (x === null || y1 === null || y2 === null || x < -50 || x > mediaSize.width + 50) {
            continue
          }
          ctx.strokeStyle = item.color
          ctx.lineWidth = Math.max(pitch, 1)
          ctx.beginPath()
          ctx.moveTo(x, y1)
          ctx.lineTo(x, y2)
          ctx.stroke()
        } else if (item.kind === 'zoneFill') {
          const pixels: Array<{ x: number; y: number }> = []
          let resolvable = item.points.length >= 3
          for (const point of item.points) {
            const x = toX(point.time)
            const y = toY(point.price)
            if (x === null || y === null) {
              resolvable = false
              break
            }
            pixels.push({ x, y })
          }
          if (!resolvable) {
            continue
          }
          if (pixels.every((point) => point.x < -50 || point.x > mediaSize.width + 50)) {
            continue
          }
          // An extended fill runs to the plot's right edge: the two
          // end anchors (polygon points 1 and 2) travel along their
          // own edges' slopes, exactly as an extended line does.
          if (item.extendRight && pixels.length === 4) {
            const extendEnd = (
              from: { x: number; y: number },
              to: { x: number; y: number },
            ): { x: number; y: number } =>
              to.x !== from.x
                ? {
                    x: mediaSize.width,
                    y: to.y + ((to.y - from.y) / (to.x - from.x)) * (mediaSize.width - to.x),
                  }
                : to
            pixels[1] = extendEnd(
              pixels[0] as { x: number; y: number },
              pixels[1] as {
                x: number
                y: number
              },
            )
            pixels[2] = extendEnd(
              pixels[3] as { x: number; y: number },
              pixels[2] as {
                x: number
                y: number
              },
            )
          }
          ctx.fillStyle = item.color
          ctx.beginPath()
          const first = pixels[0] as { x: number; y: number }
          ctx.moveTo(first.x, first.y)
          for (const point of pixels.slice(1)) {
            ctx.lineTo(point.x, point.y)
          }
          ctx.closePath()
          ctx.fill()
        } else if (item.kind === 'line') {
          const x1 = toX(item.time1)
          const y1 = toY(item.price1)
          const x2 = toX(item.time2)
          const y2 = toY(item.price2)
          if (x1 === null || y1 === null || x2 === null || y2 === null) {
            continue
          }
          if (Math.max(x1, x2) < -50 || Math.min(x1, x2) > mediaSize.width + 50) {
            continue
          }
          ctx.strokeStyle = item.color
          ctx.lineWidth = item.width
          ctx.setLineDash(item.dashed ? [5, 4] : [])
          ctx.beginPath()
          ctx.moveTo(x1, y1)
          if (item.extendRight && x2 !== x1) {
            const slope = (y2 - y1) / (x2 - x1)
            ctx.lineTo(mediaSize.width, y1 + slope * (mediaSize.width - x1))
          } else {
            ctx.lineTo(x2, y2)
          }
          ctx.stroke()
          ctx.setLineDash([])
        } else if (item.kind === 'box') {
          const y1 = toY(item.price1)
          const y2 = toY(item.price2)
          if (y1 === null || y2 === null) {
            continue
          }
          const x1 = toX(item.time1)
          const x2 = toX(item.time2)
          // An extended box runs to the plot edge on that side. Its
          // anchor can sit outside the loaded range — a channel box
          // anchored on the last bar extends past it — where the time
          // scale has no coordinate; the edge stands in for it, and
          // for an anchor off-screen on the plain side too, since the
          // visible part of the box starts at the edge either way.
          const left = item.extendLeft
            ? plotLeft
            : x1 !== null && x2 !== null
              ? Math.min(x1, x2)
              : x1 === null && x2 !== null
                ? plotLeft
                : null
          const right = item.extendRight
            ? plotRight
            : x1 !== null && x2 !== null
              ? Math.max(x1, x2)
              : x2 === null && x1 !== null
                ? plotRight
                : null
          if (left === null || right === null) {
            continue
          }
          const top = Math.min(y1, y2)
          const height = Math.abs(y2 - y1)
          const width = right - left
          ctx.fillStyle = item.background
          ctx.fillRect(left, top, width, height)
          if (item.borderWidth > 0) {
            ctx.strokeStyle = item.border
            ctx.lineWidth = item.borderWidth
            ctx.setLineDash(
              item.borderStyle.includes('dashed')
                ? [5, 4]
                : item.borderStyle.includes('dotted')
                  ? [2, 3]
                  : [],
            )
            ctx.strokeRect(left, top, width, height)
            ctx.setLineDash([])
          }
          if (item.text.length > 0 && width > 2 && height > 2) {
            // The box's text is the payload of footprint and
            // order-block scripts; without it the box is an empty
            // coloured rectangle. Text clips to the box, aligns as
            // declared, and wraps only when the script asked for it.
            const sizePx = item.textSizePx ?? Math.min(14, Math.max(7, Math.floor(height * 0.5)))
            ctx.save()
            ctx.beginPath()
            ctx.rect(left, top, width, height)
            ctx.clip()
            ctx.font = `${sizePx}px ${FONT_FAMILY_BODY}`
            ctx.fillStyle = item.textColor
            let lines = item.text.split('\n')
            if (item.textWrap) {
              lines = wrapTextLines(ctx, lines, Math.max(width - 6, 1))
            }
            const lineHeight = sizePx + 2
            const blockHeight = lines.length * lineHeight
            const blockTop =
              item.textVAlign === 'top'
                ? top + 1
                : item.textVAlign === 'bottom'
                  ? top + height - blockHeight - 1
                  : top + (height - blockHeight) / 2
            ctx.textBaseline = 'middle'
            for (const [index, line] of lines.entries()) {
              let x = left + width / 2
              if (item.textHAlign === 'left') {
                ctx.textAlign = 'left'
                x = left + 4
              } else if (item.textHAlign === 'right') {
                ctx.textAlign = 'right'
                x = left + width - 4
              } else {
                ctx.textAlign = 'center'
              }
              ctx.fillText(line, x, blockTop + index * lineHeight + lineHeight / 2)
            }
            ctx.restore()
          }
        } else if (item.kind === 'label') {
          if (item.text.length === 0) {
            continue
          }
          const x = toX(item.time)
          const y = toY(item.price)
          if (x === null || y === null || x < -60 || x > mediaSize.width + 60) {
            continue
          }
          ctx.font = `${item.sizePx}px ${FONT_FAMILY_BODY}`
          // Multi-line text (dashboard totals, zone tags) stacks its
          // lines inside the one box; a single measureText over the
          // raw string would size the box for a line that is never
          // drawn and paint the newline as a glyph gap.
          const lines = item.text.split('\n')
          const lineHeight = item.sizePx + 2
          const width = Math.max(...lines.map((line) => ctx.measureText(line).width)) + 8
          const height = lines.length * lineHeight + 4
          const offsetY = item.style.includes('up')
            ? height / 2 + 4
            : item.style.includes('down')
              ? -height / 2 - 4
              : 0
          // Locked to the anchor, painted in place like TradingView:
          // no de-collision step may fan clustered labels into a
          // detached column, and an anchor outside the visible price
          // range culls the label instead of clamping it into the
          // pane. Only the box's left edge slides into the plot area,
          // so the text never paints over the price axis.
          const top = labelTopAtAnchor(y, offsetY, height, mediaSize.height)
          if (top === null) {
            continue
          }
          const left = clampTagLeft(x, width)
          ctx.fillStyle = item.color
          ctx.beginPath()
          ctx.roundRect(left, top, width, height, 3)
          ctx.fill()
          ctx.fillStyle = item.textColor
          ctx.textAlign = 'center'
          ctx.textBaseline = 'middle'
          for (const [index, line] of lines.entries()) {
            ctx.fillText(line, left + width / 2, top + 2 + index * lineHeight + lineHeight / 2)
          }
        } else if (item.kind === 'markerLabel') {
          if (item.text.length === 0) {
            continue
          }
          const x = toX(item.time)
          if (x === null || x < -60 || x > mediaSize.width + 60) {
            continue
          }
          ctx.font = `${item.sizePx}px ${FONT_FAMILY_BODY}`
          const width = ctx.measureText(item.text).width + 8
          const height = item.sizePx + 6
          let centerY: number
          if (item.placement === 'top') {
            centerY = height / 2 + 2
          } else if (item.placement === 'bottom') {
            centerY = mediaSize.height - height / 2 - 2
          } else {
            if (item.price === undefined) {
              continue
            }
            const y = toY(item.price)
            if (y === null) {
              continue
            }
            const gap = item.gapPx ?? 4
            centerY =
              item.placement === 'above'
                ? y - height / 2 - gap
                : item.placement === 'below'
                  ? y + height / 2 + gap
                  : y
          }
          const left = clampTagLeft(x, width)
          const top = Math.min(
            Math.max(centerY - height / 2, 0),
            Math.max(mediaSize.height - height, 0),
          )
          tagJobs.push({
            box: { left, top, width, height },
            paint: (placedTop: number) => {
              ctx.fillStyle = item.color
              ctx.beginPath()
              ctx.roundRect(left, placedTop, width, height, 3)
              ctx.fill()
              ctx.fillStyle = item.textColor
              ctx.textAlign = 'center'
              ctx.textBaseline = 'middle'
              ctx.fillText(item.text, left + width / 2, placedTop + height / 2 + 0.5)
            },
          })
        } else if (item.kind === 'tradeGlyph') {
          const x = toX(item.time)
          const y = toY(item.price)
          if (x === null || y === null || x < -60 || x > mediaSize.width + 60) {
            continue
          }
          ctx.fillStyle = item.color
          ctx.beginPath()
          if (item.shape === 'circle') {
            const centerY =
              item.placement === 'above'
                ? y - GLYPH_GAP_PX - GLYPH_CIRCLE_RADIUS_PX
                : y + GLYPH_GAP_PX + GLYPH_CIRCLE_RADIUS_PX
            ctx.arc(x, centerY, GLYPH_CIRCLE_RADIUS_PX, 0, Math.PI * 2)
          } else if (item.shape === 'arrowUp') {
            // The tip points at the anchor, the body floats below it.
            const tipY = y + GLYPH_GAP_PX
            ctx.moveTo(x, tipY)
            ctx.lineTo(x - GLYPH_WIDTH_PX / 2, tipY + GLYPH_HEIGHT_PX)
            ctx.lineTo(x + GLYPH_WIDTH_PX / 2, tipY + GLYPH_HEIGHT_PX)
            ctx.closePath()
          } else {
            const tipY = y - GLYPH_GAP_PX
            ctx.moveTo(x, tipY)
            ctx.lineTo(x - GLYPH_WIDTH_PX / 2, tipY - GLYPH_HEIGHT_PX)
            ctx.lineTo(x + GLYPH_WIDTH_PX / 2, tipY - GLYPH_HEIGHT_PX)
            ctx.closePath()
          }
          ctx.fill()
        } else if (item.kind === 'tradeMarker') {
          const x = toX(item.time)
          const anchorY = toY(item.price)
          if (x === null || anchorY === null || x < plotLeft - 40 || x > plotRight + 40) {
            continue
          }
          const below = item.placement === 'below'
          // Glyph geometry, matching the tradeGlyph shapes: an
          // arrow's tip points at the anchor from its own side (an
          // up arrow floats below it, a down arrow above), a circle
          // floats just off the anchor on its placement side.
          let glyphTop: number
          let glyphHeight: number
          if (item.shape === 'circle') {
            glyphHeight = GLYPH_CIRCLE_RADIUS_PX * 2
            glyphTop = below ? anchorY + GLYPH_GAP_PX : anchorY - GLYPH_GAP_PX - glyphHeight
          } else if (item.shape === 'arrowUp') {
            glyphHeight = GLYPH_HEIGHT_PX
            glyphTop = anchorY + GLYPH_GAP_PX
          } else {
            glyphHeight = GLYPH_HEIGHT_PX
            glyphTop = anchorY - GLYPH_GAP_PX - glyphHeight
          }
          const glyphLeft = x - GLYPH_WIDTH_PX / 2
          // The tag rides past the glyph on the same side, centred on
          // the bar but clamped into the plot area.
          let tagLeft = 0
          let tagTop = 0
          let tagWidth = 0
          let tagHeight = 0
          const hasTag = item.text.length > 0
          if (hasTag) {
            ctx.font = `${item.sizePx}px ${FONT_FAMILY_BODY}`
            tagWidth = ctx.measureText(item.text).width + 8
            tagHeight = item.sizePx + 6
            tagLeft = clampTagLeft(x, tagWidth)
            tagTop = below ? glyphTop + glyphHeight + TAG_GAP_PX : glyphTop - TAG_GAP_PX - tagHeight
          }
          // The marker as a whole (glyph plus tag) slides into the
          // pane when it would spill past the top or bottom edge, so
          // an edge bar's marker stays whole; placement then works
          // from the slid base boxes, glyph and tag separately.
          const rawTop = hasTag ? Math.min(glyphTop, tagTop) : glyphTop
          const rawBottom = hasTag
            ? Math.max(glyphTop + glyphHeight, tagTop + tagHeight)
            : glyphTop + glyphHeight
          const unitHeight = rawBottom - rawTop
          const unitTop = Math.min(Math.max(rawTop, 0), Math.max(mediaSize.height - unitHeight, 0))
          const clampShift = unitTop - rawTop
          const parts: MarkerParts = hasTag
            ? {
                glyph: {
                  left: glyphLeft,
                  top: glyphTop + clampShift,
                  width: GLYPH_WIDTH_PX,
                  height: glyphHeight,
                },
                tag: {
                  left: tagLeft,
                  top: tagTop + clampShift,
                  width: tagWidth,
                  height: tagHeight,
                },
                direction: below ? 1 : -1,
                ...(item.priority ? { priority: true } : {}),
              }
            : {
                glyph: {
                  left: glyphLeft,
                  top: glyphTop + clampShift,
                  width: GLYPH_WIDTH_PX,
                  height: glyphHeight,
                },
                direction: below ? 1 : -1,
                ...(item.priority ? { priority: true } : {}),
              }
          markerJobs.push({
            parts,
            paint: (glyphOffsetPx: number, tagOffsetPx: number, showTag: boolean) => {
              const dy = clampShift + glyphOffsetPx
              ctx.fillStyle = item.color
              ctx.beginPath()
              if (item.shape === 'circle') {
                ctx.arc(
                  x,
                  glyphTop + dy + GLYPH_CIRCLE_RADIUS_PX,
                  GLYPH_CIRCLE_RADIUS_PX,
                  0,
                  Math.PI * 2,
                )
              } else if (item.shape === 'arrowUp') {
                const tipY = glyphTop + dy
                ctx.moveTo(x, tipY)
                ctx.lineTo(x - GLYPH_WIDTH_PX / 2, tipY + GLYPH_HEIGHT_PX)
                ctx.lineTo(x + GLYPH_WIDTH_PX / 2, tipY + GLYPH_HEIGHT_PX)
                ctx.closePath()
              } else {
                const tipY = glyphTop + dy + GLYPH_HEIGHT_PX
                ctx.moveTo(x, tipY)
                ctx.lineTo(x - GLYPH_WIDTH_PX / 2, tipY - GLYPH_HEIGHT_PX)
                ctx.lineTo(x + GLYPH_WIDTH_PX / 2, tipY - GLYPH_HEIGHT_PX)
                ctx.closePath()
              }
              ctx.fill()
              if (showTag && hasTag) {
                const top = tagTop + clampShift + tagOffsetPx
                ctx.fillStyle = item.color
                ctx.beginPath()
                ctx.roundRect(tagLeft, top, tagWidth, tagHeight, 3)
                ctx.fill()
                ctx.fillStyle = item.textColor
                ctx.textAlign = 'center'
                ctx.textBaseline = 'middle'
                ctx.fillText(item.text, tagLeft + tagWidth / 2, top + tagHeight / 2 + 0.5)
              }
            },
          })
        }
      }
      // Trade markers place first among the collected jobs: their
      // placed glyph and tag boxes become obstacles for the tag pass.
      // Pine labels already painted in place during the pass, so a
      // marker at the same spot paints over the label, never under
      // it.
      let markerBoxes: TagBox[] = []
      if (markerJobs.length > 0) {
        const placements = placeMarkerParts(
          markerJobs.map((job) => job.parts),
          mediaSize.height,
        )
        markerBoxes = markerJobs.flatMap((job, index) => {
          const placement = placements[index]
          if (!placement) {
            return []
          }
          const boxes: TagBox[] = [
            { ...job.parts.glyph, top: job.parts.glyph.top + placement.glyphOffsetPx },
          ]
          if (job.parts.tag && placement.tagVisible) {
            boxes.push({ ...job.parts.tag, top: job.parts.tag.top + placement.tagOffsetPx })
          }
          return boxes
        })
        // Priority jobs (the jumped-to trade) paint last, so a
        // neighbour's glyph cannot paint over the tag the jump
        // landed on; every other job keeps its input order.
        const paintOrder = markerJobs
          .map((job, index) => ({ job, index }))
          .sort(
            (a, b) => Number(a.job.parts.priority === true) - Number(b.job.parts.priority === true),
          )
        for (const { job, index } of paintOrder) {
          const placement = placements[index]
          if (placement) {
            job.paint(placement.glyphOffsetPx, placement.tagOffsetPx, placement.tagVisible)
          }
        }
      }
      if (tagJobs.length > 0) {
        const placed = placeTags(
          tagJobs.map((job) => job.box),
          mediaSize.height,
          markerBoxes,
        )
        for (const [index, job] of tagJobs.entries()) {
          const placement = placed[index]
          if (placement?.visible) {
            job.paint(placement.top)
          }
        }
      }
      ctx.restore()
    })
  }
}

class GraphicsPaneView {
  private readonly _renderer: GraphicsRenderer
  private readonly _layer: 'bottom' | 'top'

  constructor(owner: PrimitiveOwner, layer: 'bottom' | 'top') {
    this._renderer = new GraphicsRenderer(owner, layer)
    this._layer = layer
  }

  zOrder(): 'bottom' | 'top' {
    return this._layer
  }

  renderer(): GraphicsRenderer {
    return this._renderer
  }
}

/**
 * One script-graphics primitive for one layer ("bottom": bands + fills,
 * under the candles; "top": lines, boxes, labels, over them).
 */
export class ScriptGraphicsPrimitive implements ISeriesPrimitive {
  private readonly _owner: PrimitiveOwner
  private readonly _layer: 'bottom' | 'top'
  private _paneView: GraphicsPaneView | undefined

  constructor(store: GraphicsStore, layer: 'bottom' | 'top') {
    this._owner = { store, chart: undefined, series: undefined, requestUpdate: undefined }
    this._layer = layer
  }

  attached(param: SeriesAttachedParameter): void {
    this._owner.chart = param.chart
    this._owner.series = param.series as ISeriesApi<'Candlestick'>
    this._owner.requestUpdate = param.requestUpdate
    this._paneView = new GraphicsPaneView(this._owner, this._layer)
  }

  detached(): void {
    this._owner.chart = undefined
    this._owner.series = undefined
    this._owner.requestUpdate = undefined
  }

  paneViews(): readonly GraphicsPaneView[] {
    return this._paneView ? [this._paneView] : []
  }

  updateAllViews(): void {
    // The renderer reads the store at draw time; nothing to precompute.
  }

  requestRedraw(): void {
    this._owner.requestUpdate?.()
  }
}
