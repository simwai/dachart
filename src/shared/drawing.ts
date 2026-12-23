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

export const drawingKindSchema = z.enum(["trendline", "ray", "fib"])

export type DrawingKind = z.infer<typeof drawingKindSchema>

export const drawingAnchorSchema = z.object({
  timeMs: z.number().int().min(0),
  price: z.number(),
})

export type DrawingAnchor = z.infer<typeof drawingAnchorSchema>

export const drawingSchema = z.object({
  /** Client-generated id (crypto.randomUUID); stable across edits. */
  id: z.string().min(1).max(MAX_DRAWING_ID_LENGTH),
  paneIndex: z
    .number()
    .int()
    .min(0)
    .max(MAX_PANES - 1),
  kind: drawingKindSchema,
  /** For a ray: origin and direction point, not start and end. */
  anchors: z.tuple([drawingAnchorSchema, drawingAnchorSchema]),
  color: z.string().regex(COLOR_PATTERN),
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

export type DrawingPart = "anchor-0" | "anchor-1" | "body"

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
      readonly part: "anchor-0" | "anchor-1"
      readonly x: number
      readonly y: number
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

export function buildDrawingRenderItems(
  drawings: readonly Drawing[],
  view: DrawingView,
  selectedId: string | undefined,
): readonly DrawingRenderItem[] {
  const items: DrawingRenderItem[] = []
  for (const drawing of drawings) {
    const [first, second] = drawing.anchors
    const p1 = anchorPoint(first, view)
    const p2 = anchorPoint(second, view)
    if (!p1 || !p2) {
      continue
    }
    const selected = drawing.id === selectedId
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
): DrawingHit | undefined {
  for (const item of items) {
    if (item.kind === "handle" && Math.hypot(x - item.x, y - item.y) <= HANDLE_HIT_PX) {
      return { drawingId: item.drawingId, part: item.part }
    }
  }
  let best: DrawingHit | undefined
  let bestDistance = BODY_HIT_PX
  for (const item of items) {
    if (item.kind !== "segment") {
      continue
    }
    const distance = distanceToSegment(x, y, item.x1, item.y1, item.x2, item.y2)
    if (distance <= bestDistance) {
      bestDistance = distance
      best = { drawingId: item.drawingId, part: "body" }
    }
  }
  return best
}
