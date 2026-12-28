// Drawings are stored as anchors in time/price, never as pixels: anchors
// convert to pixels at draw time, so a drawing survives pan, zoom, reload
// and timeframe changes by construction.
import { z } from "zod"

import { MAX_PANES } from "./layout.js"

export const MAX_DRAWINGS_PER_LAYOUT = 500

export const DEFAULT_DRAWING_COLOR = "#9a8ac6"

export const FIB_LEVELS: readonly number[] = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1]

const COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/
const MAX_DRAWING_ID_LENGTH = 64

export const drawingKindSchema = z.enum([
  "trendline",
  "ray",
  "fib",
  "position-long",
  "position-short",
  "brush",
])

/** A freehand stroke is capped so one drawing stays a small fraction
 * of the layout body budget no matter how long the drag runs. */
export const MAX_BRUSH_POINTS = 1000

export type DrawingKind = z.infer<typeof drawingKindSchema>

export const drawingAnchorSchema = z.object({
  timeMs: z.number().int().min(0),
  price: z.number(),
})

export type DrawingAnchor = z.infer<typeof drawingAnchorSchema>

export const drawingSchema = z
  .object({
    /** Client-generated id (crypto.randomUUID); stable across edits. */
    id: z.string().min(1).max(MAX_DRAWING_ID_LENGTH),
    paneIndex: z
      .number()
      .int()
      .min(0)
      .max(MAX_PANES - 1),
    kind: drawingKindSchema,
    /** For a ray: origin and direction point, not start and end. For a
     * position: the entry point and the box's far corner at entry level
     * (its time sets the box width, its price follows the entry). For a
     * brush stroke: the first and last points, duplicated from `points`
     * so every consumer that reads the anchor pair stays sane. */
    anchors: z.tuple([drawingAnchorSchema, drawingAnchorSchema]),
    color: z.string().regex(COLOR_PATTERN),
    /** Positions only: the target and stop prices. Optional so sets
     * stored before positions existed keep parsing unchanged. */
    targetPrice: z.number().optional(),
    stopPrice: z.number().optional(),
    /** Brush only: the full freehand polyline. The other kinds are
     * fully described by their anchor pair and never carry points. */
    points: z.array(drawingAnchorSchema).min(2).max(MAX_BRUSH_POINTS).optional(),
  })
  .superRefine((drawing, ctx) => {
    // A brush without its points would render as a straight line
    // between its anchors: a different drawing than the one drawn.
    if (drawing.kind === "brush" && drawing.points === undefined) {
      ctx.addIssue({
        code: "custom",
        message: "A brush drawing must carry its points.",
        path: ["points"],
      })
    }
  })

export type Drawing = z.infer<typeof drawingSchema>

export const drawingSetSchema = z
  .object({
    drawings: z.array(drawingSchema).max(MAX_DRAWINGS_PER_LAYOUT),
  })
  .superRefine((set, ctx) => {
    const seen = new Set<string>()
    for (const drawing of set.drawings) {
      if (seen.has(drawing.id)) {
        ctx.addIssue({
          code: "custom",
          message: "Drawing ids must be unique within a set.",
          path: ["drawings"],
        })
        return
      }
      seen.add(drawing.id)
    }
  })

// The public type keeps its readonly array (the web stores hold drawing
// sets as readonly data); the schema output is assignable to it, and the
// parse function below is type-checked against it, so the two cannot drift.
export interface DrawingSet {
  readonly drawings: readonly Drawing[]
}

export function parseDrawingAnchor(value: unknown): DrawingAnchor | undefined {
  const parsed = drawingAnchorSchema.safeParse(value)
  return parsed.success ? parsed.data : undefined
}

export function parseDrawing(value: unknown): Drawing | undefined {
  const parsed = drawingSchema.safeParse(value)
  return parsed.success ? parsed.data : undefined
}

export function parseDrawingSet(value: unknown): DrawingSet | undefined {
  const parsed = drawingSetSchema.safeParse(value)
  return parsed.success ? parsed.data : undefined
}

export function fibLevelPrice(price1: number, price2: number, level: number): number {
  return price1 + (price2 - price1) * level
}

export function fibLevelPrices(drawing: Drawing): readonly number[] {
  const [first, second] = drawing.anchors
  return FIB_LEVELS.map((level) => fibLevelPrice(first.price, second.price, level))
}

export interface SnapCandle {
  readonly timeMs: number
  readonly open: number
  readonly high: number
  readonly low: number
  readonly close: number
}

/**
 * Magnet snap: move an anchor's price onto the nearest OHLC value of the
 * candle at the anchor's time. The returned price is the candle's own
 * float (strict identity, no rounding). Anchors whose time matches no
 * candle pass through unchanged.
 */
export function snapAnchorToOHLC(
  anchor: DrawingAnchor,
  candles: readonly SnapCandle[],
): DrawingAnchor {
  const candle = candles.find((entry) => entry.timeMs === anchor.timeMs)
  if (!candle) {
    return anchor
  }
  let best = candle.open
  for (const candidate of [candle.high, candle.low, candle.close]) {
    if (Math.abs(candidate - anchor.price) < Math.abs(best - anchor.price)) {
      best = candidate
    }
  }
  return best === anchor.price ? anchor : { timeMs: anchor.timeMs, price: best }
}

export interface DrawingView {
  readonly timeToX: (timeSec: number) => number | null
  readonly priceToY: (price: number) => number | null
  readonly width: number
  readonly height: number
  readonly showFibLabels: boolean
}

export type DrawingPart = "anchor-0" | "anchor-1" | "body" | "target" | "stop"

export type DrawingRenderItem =
  | {
      readonly kind: "segment"
      readonly drawingId: string
      readonly part: DrawingPart
      readonly x1: number
      readonly y1: number
      readonly x2: number
      readonly y2: number
      readonly color: string
      readonly selected: boolean
    }
  | {
      readonly kind: "fib-label"
      readonly drawingId: string
      readonly x: number
      readonly y: number
      readonly text: string
    }
  | {
      readonly kind: "handle"
      readonly drawingId: string
      readonly part: DrawingPart
      readonly x: number
      readonly y: number
    }
  | {
      readonly kind: "zone"
      readonly drawingId: string
      readonly part: "body"
      readonly x1: number
      readonly y1: number
      readonly x2: number
      readonly y2: number
      readonly tone: "profit" | "loss"
    }
  | {
      readonly kind: "position-label"
      readonly drawingId: string
      readonly x: number
      readonly y: number
      readonly text: string
    }

const CULL_MARGIN_PX = 64
/** Fib labels need horizontal room; below this bar pitch they are LOD-off. */
export const FIB_LABEL_MIN_PITCH_PX = 6

interface Point {
  readonly x: number
  readonly y: number
}

function anchorPoint(anchor: DrawingAnchor, view: DrawingView): Point | undefined {
  const x = view.timeToX(Math.floor(anchor.timeMs / 1000))
  const y = view.priceToY(anchor.price)
  if (x === null || y === null) {
    return undefined
  }
  return { x, y }
}

function rayEnd(from: Point, through: Point, view: DrawingView): Point {
  const dx = through.x - from.x
  const dy = through.y - from.y
  if (dx === 0 && dy === 0) {
    return through
  }
  // Smallest positive t that takes the ray to any viewport edge (with margin).
  let t = Number.POSITIVE_INFINITY
  const edges: ReadonlyArray<readonly [number, number]> = [
    [dx, -CULL_MARGIN_PX - from.x],
    [dx, view.width + CULL_MARGIN_PX - from.x],
    [dy, -CULL_MARGIN_PX - from.y],
    [dy, view.height + CULL_MARGIN_PX - from.y],
  ]
  for (const [component, delta] of edges) {
    if (component !== 0) {
      const candidate = delta / component
      if (candidate > 0 && candidate < t) {
        t = candidate
      }
    }
  }
  if (!Number.isFinite(t)) {
    return through
  }
  return { x: from.x + dx * t, y: from.y + dy * t }
}

function isCulled(x1: number, x2: number, view: DrawingView): boolean {
  return Math.max(x1, x2) < -CULL_MARGIN_PX || Math.min(x1, x2) > view.width + CULL_MARGIN_PX
}

function formatPrice(price: number): string {
  return price.toFixed(2)
}

/**
 * The position readout: risk:reward from the two distances, each with
 * its signed price distance and percent of the entry. Recomputed from
 * the stored prices on every render, so it tracks handle drags live.
 */
export function positionLabelText(drawing: Drawing): string | undefined {
  const { targetPrice, stopPrice } = drawing
  if (targetPrice === undefined || stopPrice === undefined) {
    return undefined
  }
  const entry = drawing.anchors[0].price
  const targetDistance = targetPrice - entry
  const stopDistance = stopPrice - entry
  const risk = Math.abs(stopDistance)
  const rr = risk > 0 ? Math.abs(targetDistance) / risk : 0
  const signed = (distance: number): string =>
    `${distance >= 0 ? "+" : "−"}${formatPrice(Math.abs(distance))}`
  const percent = (distance: number): string =>
    entry !== 0 ? `${signed((distance / entry) * 100)}%` : "—"
  return `RR ${rr.toFixed(2)} · Target ${signed(targetDistance)} (${percent(targetDistance)}) · Stop ${signed(stopDistance)} (${percent(stopDistance)})`
}

export function buildDrawingRenderItems(
  drawings: readonly Drawing[],
  view: DrawingView,
  selectedId: string | undefined,
): readonly DrawingRenderItem[] {
  const items: DrawingRenderItem[] = []
  for (const drawing of drawings) {
    if (drawing.kind === "brush") {
      // A stroke is a polyline of plain body segments, so hit-testing,
      // selection underlay and body drags treat it like any other
      // line; only its first and last points carry handles.
      const points: Point[] = []
      for (const anchor of drawing.points ?? []) {
        const point = anchorPoint(anchor, view)
        if (point) {
          points.push(point)
        }
      }
      const head = points[0]
      const tail = points[points.length - 1]
      if (!head || !tail || points.length < 2) {
        continue
      }
      let minX = head.x
      let maxX = head.x
      for (const point of points) {
        minX = Math.min(minX, point.x)
        maxX = Math.max(maxX, point.x)
      }
      if (isCulled(minX, maxX, view)) {
        continue
      }
      const selected = drawing.id === selectedId
      for (let index = 1; index < points.length; index += 1) {
        const from = points[index - 1]
        const to = points[index]
        if (!from || !to) {
          continue
        }
        items.push({
          kind: "segment",
          drawingId: drawing.id,
          part: "body",
          x1: from.x,
          y1: from.y,
          x2: to.x,
          y2: to.y,
          color: drawing.color,
          selected,
        })
      }
      if (selected) {
        items.push({
          kind: "handle",
          drawingId: drawing.id,
          part: "anchor-0",
          x: head.x,
          y: head.y,
        })
        items.push({
          kind: "handle",
          drawingId: drawing.id,
          part: "anchor-1",
          x: tail.x,
          y: tail.y,
        })
      }
      continue
    }
    const [first, second] = drawing.anchors
    const p1 = anchorPoint(first, view)
    const p2 = anchorPoint(second, view)
    if (!p1 || !p2) {
      continue
    }
    const selected = drawing.id === selectedId
    if (drawing.kind === "position-long" || drawing.kind === "position-short") {
      if (isCulled(p1.x, p2.x, view)) {
        continue
      }
      const x1 = Math.min(p1.x, p2.x)
      const x2 = Math.max(p1.x, p2.x)
      const entryY = p1.y
      const targetY = drawing.targetPrice !== undefined ? view.priceToY(drawing.targetPrice) : null
      const stopY = drawing.stopPrice !== undefined ? view.priceToY(drawing.stopPrice) : null
      // Zones first so the lines and label paint over them.
      if (targetY !== null) {
        items.push({
          kind: "zone",
          drawingId: drawing.id,
          part: "body",
          x1,
          y1: entryY,
          x2,
          y2: targetY,
          tone: "profit",
        })
      }
      if (stopY !== null) {
        items.push({
          kind: "zone",
          drawingId: drawing.id,
          part: "body",
          x1,
          y1: entryY,
          x2,
          y2: stopY,
          tone: "loss",
        })
      }
      items.push({
        kind: "segment",
        drawingId: drawing.id,
        part: "anchor-0",
        x1,
        y1: entryY,
        x2,
        y2: entryY,
        color: drawing.color,
        selected,
      })
      if (targetY !== null) {
        items.push({
          kind: "segment",
          drawingId: drawing.id,
          part: "target",
          x1,
          y1: targetY,
          x2,
          y2: targetY,
          color: drawing.color,
          selected,
        })
      }
      if (stopY !== null) {
        items.push({
          kind: "segment",
          drawingId: drawing.id,
          part: "stop",
          x1,
          y1: stopY,
          x2,
          y2: stopY,
          color: drawing.color,
          selected,
        })
      }
      const label = positionLabelText(drawing)
      if (label) {
        items.push({
          kind: "position-label",
          drawingId: drawing.id,
          x: x1 + 4,
          y: entryY - 10,
          text: label,
        })
      }
      if (selected) {
        items.push({ kind: "handle", drawingId: drawing.id, part: "anchor-0", x: x1, y: entryY })
        items.push({ kind: "handle", drawingId: drawing.id, part: "anchor-1", x: x2, y: entryY })
        if (targetY !== null) {
          items.push({ kind: "handle", drawingId: drawing.id, part: "target", x: x2, y: targetY })
        }
        if (stopY !== null) {
          items.push({ kind: "handle", drawingId: drawing.id, part: "stop", x: x2, y: stopY })
        }
      }
      continue
    }
    if (drawing.kind === "trendline") {
      if (isCulled(p1.x, p2.x, view)) {
        continue
      }
      items.push({
        kind: "segment",
        drawingId: drawing.id,
        part: "body",
        x1: p1.x,
        y1: p1.y,
        x2: p2.x,
        y2: p2.y,
        color: drawing.color,
        selected,
      })
    } else if (drawing.kind === "ray") {
      const end = rayEnd(p1, p2, view)
      if (isCulled(p1.x, end.x, view)) {
        continue
      }
      items.push({
        kind: "segment",
        drawingId: drawing.id,
        part: "body",
        x1: p1.x,
        y1: p1.y,
        x2: end.x,
        y2: end.y,
        color: drawing.color,
        selected,
      })
    } else {
      if (isCulled(p1.x, p2.x, view)) {
        continue
      }
      const prices = fibLevelPrices(drawing)
      for (let index = 0; index < prices.length; index += 1) {
        const price = prices[index]
        const level = FIB_LEVELS[index]
        if (price === undefined || level === undefined) {
          continue
        }
        const y = view.priceToY(price)
        if (y === null) {
          continue
        }
        items.push({
          kind: "segment",
          drawingId: drawing.id,
          part: "body",
          x1: p1.x,
          y1: y,
          x2: p2.x,
          y2: y,
          color: drawing.color,
          selected,
        })
        if (view.showFibLabels) {
          items.push({
            kind: "fib-label",
            drawingId: drawing.id,
            x: Math.min(p1.x, p2.x),
            y,
            text: `${(level * 100).toFixed(1)}% ${price.toFixed(2)}`,
          })
        }
      }
    }
    if (selected) {
      items.push({
        kind: "handle",
        drawingId: drawing.id,
        part: "anchor-0",
        x: p1.x,
        y: p1.y,
      })
      items.push({
        kind: "handle",
        drawingId: drawing.id,
        part: "anchor-1",
        x: p2.x,
        y: p2.y,
      })
    }
  }
  return items
}

export function distanceToSegment(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): number {
  const dx = x2 - x1
  const dy = y2 - y1
  const lengthSq = dx * dx + dy * dy
  let t = 0
  if (lengthSq > 0) {
    t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lengthSq))
  }
  const closestX = x1 + t * dx
  const closestY = y1 + t * dy
  return Math.hypot(px - closestX, py - closestY)
}

export interface DrawingHit {
  readonly drawingId: string
  readonly part: DrawingPart
}

export const HANDLE_HIT_PX = 7
export const BODY_HIT_PX = 6

export function hitTestDrawingItems(
  items: readonly DrawingRenderItem[],
  x: number,
  y: number,
  // Coarse pointers (touch, pen) get a multiple of the mouse tolerance:
  // a 7px handle is ungrabbable with a finger, and TradingView widens
  // its touch slop the same way. The visuals do not grow with it.
  tolerance = 1,
): DrawingHit | undefined {
  for (const item of items) {
    if (item.kind === "handle" && Math.hypot(x - item.x, y - item.y) <= HANDLE_HIT_PX * tolerance) {
      return { drawingId: item.drawingId, part: item.part }
    }
  }
  let best: DrawingHit | undefined
  let bestDistance = BODY_HIT_PX * tolerance
  for (const item of items) {
    if (item.kind !== "segment") {
      continue
    }
    const distance = distanceToSegment(x, y, item.x1, item.y1, item.x2, item.y2)
    if (distance <= bestDistance) {
      bestDistance = distance
      best = { drawingId: item.drawingId, part: item.part }
    }
  }
  if (best) {
    return best
  }
  // A position's zones are its body: a press anywhere inside the box
  // grabs the whole position, below every line and handle above.
  for (const item of items) {
    if (item.kind !== "zone") {
      continue
    }
    const withinX = x >= Math.min(item.x1, item.x2) && x <= Math.max(item.x1, item.x2)
    const withinY = y >= Math.min(item.y1, item.y2) && y <= Math.max(item.y1, item.y2)
    if (withinX && withinY) {
      return { drawingId: item.drawingId, part: "body" }
    }
  }
  return undefined
}

function orientation(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
): number {
  return Math.sign((bx - ax) * (cy - ay) - (by - ay) * (cx - ax))
}

function pointOnSegment(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): boolean {
  return (
    px >= Math.min(x1, x2) &&
    px <= Math.max(x1, x2) &&
    py >= Math.min(y1, y2) &&
    py <= Math.max(y1, y2)
  )
}

function segmentsIntersect(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  x3: number,
  y3: number,
  x4: number,
  y4: number,
): boolean {
  const d1 = orientation(x3, y3, x4, y4, x1, y1)
  const d2 = orientation(x3, y3, x4, y4, x2, y2)
  const d3 = orientation(x1, y1, x2, y2, x3, y3)
  const d4 = orientation(x1, y1, x2, y2, x4, y4)
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) {
    return true
  }
  // Collinear touches count: a wipe running along a line still hits it.
  if (d1 === 0 && pointOnSegment(x1, y1, x3, y3, x4, y4)) {
    return true
  }
  if (d2 === 0 && pointOnSegment(x2, y2, x3, y3, x4, y4)) {
    return true
  }
  if (d3 === 0 && pointOnSegment(x3, y3, x1, y1, x2, y2)) {
    return true
  }
  if (d4 === 0 && pointOnSegment(x4, y4, x1, y1, x2, y2)) {
    return true
  }
  return false
}

export function distanceBetweenSegments(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  x3: number,
  y3: number,
  x4: number,
  y4: number,
): number {
  // Degenerate segments reduce to the point forms, which the
  // intersection test cannot be trusted with.
  const firstIsPoint = x1 === x2 && y1 === y2
  const secondIsPoint = x3 === x4 && y3 === y4
  if (firstIsPoint && secondIsPoint) {
    return Math.hypot(x1 - x3, y1 - y3)
  }
  if (firstIsPoint) {
    return distanceToSegment(x1, y1, x3, y3, x4, y4)
  }
  if (secondIsPoint) {
    return distanceToSegment(x3, y3, x1, y1, x2, y2)
  }
  if (segmentsIntersect(x1, y1, x2, y2, x3, y3, x4, y4)) {
    return 0
  }
  return Math.min(
    distanceToSegment(x1, y1, x3, y3, x4, y4),
    distanceToSegment(x2, y2, x3, y3, x4, y4),
    distanceToSegment(x3, y3, x1, y1, x2, y2),
    distanceToSegment(x4, y4, x1, y1, x2, y2),
  )
}

/**
 * Every drawing a pointer path touches, for the eraser's wipe: the
 * test is segment-against-segment, so a fast swipe cannot jump over a
 * thin line between two move events the way point sampling could.
 */
export function hitTestDrawingItemsAlongSegment(
  items: readonly DrawingRenderItem[],
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  tolerance = 1,
): readonly string[] {
  const hits: string[] = []
  const seen = new Set<string>()
  const add = (drawingId: string): void => {
    if (!seen.has(drawingId)) {
      seen.add(drawingId)
      hits.push(drawingId)
    }
  }
  for (const item of items) {
    if (
      item.kind === "handle" &&
      distanceToSegment(item.x, item.y, x1, y1, x2, y2) <= HANDLE_HIT_PX * tolerance
    ) {
      add(item.drawingId)
    }
  }
  for (const item of items) {
    if (
      item.kind === "segment" &&
      distanceBetweenSegments(x1, y1, x2, y2, item.x1, item.y1, item.x2, item.y2) <=
        BODY_HIT_PX * tolerance
    ) {
      add(item.drawingId)
    }
  }
  for (const item of items) {
    if (item.kind !== "zone") {
      continue
    }
    const rx1 = Math.min(item.x1, item.x2)
    const rx2 = Math.max(item.x1, item.x2)
    const ry1 = Math.min(item.y1, item.y2)
    const ry2 = Math.max(item.y1, item.y2)
    const inside = (px: number, py: number): boolean =>
      px >= rx1 && px <= rx2 && py >= ry1 && py <= ry2
    const distance =
      inside(x1, y1) || inside(x2, y2)
        ? 0
        : Math.min(
            distanceBetweenSegments(x1, y1, x2, y2, rx1, ry1, rx2, ry1),
            distanceBetweenSegments(x1, y1, x2, y2, rx2, ry1, rx2, ry2),
            distanceBetweenSegments(x1, y1, x2, y2, rx2, ry2, rx1, ry2),
            distanceBetweenSegments(x1, y1, x2, y2, rx1, ry2, rx1, ry1),
          )
    if (distance <= BODY_HIT_PX * tolerance) {
      add(item.drawingId)
    }
  }
  return hits
}
