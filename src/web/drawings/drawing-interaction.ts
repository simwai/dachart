// The chart's drawing gestures as one state machine: draft creation
// (click-click or press-drag-release), anchor and body drags, the
// brush stroke and the eraser wipe. The host component owns the chart
// itself; everything the gestures need from it arrives through the
// host accessors, and every finished edit leaves through the host's
// emit callbacks, so this module never touches Vue or the DOM tree
// beyond the pointer events it is handed.
import type { IChartApi, ISeriesApi, Logical, UTCTimestamp } from "lightweight-charts"
import { from } from "super-result"

import type { Candle } from "../../shared/candle.js"
import {
  buildDrawingRenderItems,
  channelOffsetForPoint,
  DEFAULT_DRAWING_COLOR,
  FIB_LABEL_MIN_PITCH_PX,
  hitTestDrawingItems,
  hitTestDrawingItemsAlongSegment,
  MAX_BRUSH_POINTS,
  snapAnchorToOHLC,
  type Drawing,
  type DrawingAnchor,
  type DrawingPart,
  type DrawingRenderItem,
} from "../../shared/drawing.js"
import { type DrawingView } from "../../shared/drawing-view.js"
import { i18n } from "../i18n"
import type { DrawingTool } from "../stores/drawing-store"
import { ManualDrawingsPrimitive, type ManualDrawingStore } from "./manual-drawings"

export interface DrawingInteractionHost {
  chart(): IChartApi | undefined
  series(): ISeriesApi<"Candlestick"> | undefined
  container(): HTMLElement | undefined
  candles(): readonly Candle[]
  tool(): DrawingTool
  magnet(): boolean
  drawings(): readonly Drawing[]
  selectedId(): string | undefined
  paneIndex(): number
  emitAdd(drawing: Drawing): void
  emitUpdate(drawing: Drawing): void
  emitSelect(id: string | undefined): void
  emitDeleteSelected(): void
  emitRemove(id: string): void
  emitEraseStart(): void
  emitEraseEnd(): void
  emitToolChange(tool: DrawingTool): void
}

export interface DrawingInteraction {
  /** The render-item store the paint primitive reads. */
  readonly store: ManualDrawingStore
  readonly primitive: ManualDrawingsPrimitive
  refreshItems(): void
  applyInteractionLock(): void
  cursor(): string
  onPointerDown(event: PointerEvent): void
  onPointerMove(event: PointerEvent): void
  onPointerUp(event: PointerEvent): void
  onPointerCancel(): void
  onKeyDown(event: KeyboardEvent): void
  onDoubleClick(event: MouseEvent): void
  onToolChanged(): void
  /** The time at a plot x, for the host's pick mode. */
  timeAtX(x: number): number | undefined
  /** The bar nearest a time, for the host's pick mode. */
  snapTimeToCandle(timeMs: number): number
}

// CSS has no eraser cursor; a small outline glyph stands in for one.
const ERASER_CURSOR = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='24' height='24'%3E%3Cpath d='M5 16 L14 7 L20 13 L15 19 L10 19 L5 16 Z' fill='none' stroke='%23e8e6f0' stroke-width='1.5'/%3E%3C/svg%3E") 5 19, crosshair`

/** Below this pointer travel a brush move adds no point: the stroke
 * stays light without losing its shape. */
const BRUSH_MIN_STEP_PX = 2

interface DragState {
  readonly id: string
  readonly part: DrawingPart
  /** The pointer anchor where the drag started (unsnapped). */
  readonly start: DrawingAnchor
  readonly original: Drawing
  moved: boolean
}

interface BrushStroke {
  readonly id: string
  readonly points: DrawingAnchor[]
}

export function createDrawingInteraction(host: DrawingInteractionHost): DrawingInteraction {
  const store: ManualDrawingStore = { items: [] }
  const primitive = new ManualDrawingsPrimitive(store)

  let draft: Drawing | undefined
  /** True once the first click of a click-click creation has landed. */
  let draftAwaitingSecondClick = false
  /** The channel is the one three-click tool: stage 1 places the base
   * line's anchors, stage 2 only sets the offset. */
  let draftStage: 1 | 2 = 1
  /** Hit targets exclude locked drawings (they render but take no
   * pointer input); the paint items keep everything visible. */
  let hitItems: readonly DrawingRenderItem[] = []
  let draftStartPixel: { x: number; y: number } | undefined
  // Pointer drags run against a local render-only override map and are
  // emitted once, on pointerup.
  const dragOverrides = new Map<string, Drawing>()
  let drag: DragState | undefined
  /** The draft's current end under the pointer, for Enter/double-click finish. */
  let lastDraftAnchor: DrawingAnchor | undefined

  let brushStroke: BrushStroke | undefined
  let brushLastPixel: { x: number; y: number } | undefined

  let eraseLast: { x: number; y: number } | undefined
  let erasePointerType = "mouse"
  /** Render items lag one prop round-trip behind an erase emit, so the
   * ids already wiped in this drag are remembered locally and skipped. */
  const erasedThisDrag = new Set<string>()

  function activeTool(): DrawingTool {
    return host.tool()
  }

  function cursor(): string {
    const tool = activeTool()
    if (tool === "eraser") {
      return ERASER_CURSOR
    }
    return tool === "cursor" ? "default" : "crosshair"
  }

  function brushPreview(): Drawing | undefined {
    const stroke = brushStroke
    const head = stroke?.points[0]
    const tail = stroke?.points[stroke.points.length - 1]
    if (!stroke || !head || !tail || stroke.points.length < 2) {
      return undefined
    }
    return {
      id: stroke.id,
      paneIndex: host.paneIndex(),
      kind: "brush",
      anchors: [head, tail],
      points: stroke.points,
      color: DEFAULT_DRAWING_COLOR,
    }
  }

  function renderedDrawings(): readonly Drawing[] {
    const base = host.drawings().map((drawing) => dragOverrides.get(drawing.id) ?? drawing)
    const withDraft = draft ? [...base, draft] : base
    const preview = brushPreview()
    return preview ? [...withDraft, preview] : withDraft
  }

  /** The logical index of a time, projected into the whitespace the
   * same way timeAtX projects clicks out of it. */
  function timeToLogicalIndex(timeMs: number): number | undefined {
    const candles = host.candles()
    const first = candles[0]
    const last = candles[candles.length - 1]
    if (!first || !last) {
      return undefined
    }
    const stepMs =
      candles.length > 1 ? Math.max(1, (candles[1]?.timeMs ?? 0) - first.timeMs) : 60_000
    if (timeMs <= first.timeMs) {
      return (timeMs - first.timeMs) / stepMs
    }
    if (timeMs >= last.timeMs) {
      return candles.length - 1 + (timeMs - last.timeMs) / stepMs
    }
    let lo = 0
    let hi = candles.length - 1
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1
      const midTime = candles[mid]?.timeMs ?? 0
      if (midTime <= timeMs) {
        lo = mid
      } else {
        hi = mid
      }
    }
    const loTime = candles[lo]?.timeMs ?? first.timeMs
    const hiTime = candles[hi]?.timeMs ?? last.timeMs
    const span = hiTime - loTime
    return span > 0 ? lo + (timeMs - loTime) / span : lo
  }

  function refreshItems(): void {
    const chart = host.chart()
    const series = host.series()
    const container = host.container()
    if (!chart || !series || !container) {
      return
    }
    const timeScale = chart.timeScale()
    // The chart can be mid-teardown here; an unreadable spacing reads as 0.
    const spacing = from(() => timeScale.options().barSpacing)
    const barSpacing = spacing.ok ? spacing.value : 0
    const view: DrawingView = {
      // The library maps only loaded-bar times to pixels; whitespace
      // anchors resolve through their projected logical index instead,
      // so a drawing in the whitespace stays drawn and selectable.
      timeToX: (timeSec) => {
        const direct = timeScale.timeToCoordinate(timeSec as UTCTimestamp)
        if (direct !== null) {
          return direct
        }
        const logical = timeToLogicalIndex(timeSec * 1000)
        return logical === undefined ? null : timeScale.logicalToCoordinate(logical as Logical)
      },
      priceToY: (price) => series.priceToCoordinate(price),
      width: container.clientWidth,
      height: container.clientHeight,
      showFibLabels: barSpacing >= FIB_LABEL_MIN_PITCH_PX,
    }
    const rendered = renderedDrawings()
    store.items = buildDrawingRenderItems(rendered, view, host.selectedId())
    hitItems = buildDrawingRenderItems(
      rendered.filter((drawing) => drawing.locked !== true),
      view,
      host.selectedId(),
    )
    primitive.requestRedraw()
  }

  /**
   * Lock the chart's own scroll/scale while a drawing tool is active or a
   * drag/draft is in progress, so pointer gestures belong to the drawings.
   */
  function applyInteractionLock(): void {
    const chart = host.chart()
    if (!chart) {
      return
    }
    const locked = activeTool() !== "cursor" || drag !== undefined || draft !== undefined
    chart.applyOptions({ handleScroll: !locked, handleScale: !locked })
  }

  function snapTimeToCandle(timeMs: number): number {
    let best: number | undefined
    for (const candle of host.candles()) {
      if (best === undefined || Math.abs(candle.timeMs - timeMs) < Math.abs(best - timeMs)) {
        best = candle.timeMs
      }
    }
    return best ?? timeMs
  }

  /**
   * Snap to a bar only when the point sits over that bar's own slot:
   * whitespace anchors (before the first bar, after the last) keep
   * their projected time instead of being yanked onto the edge bar.
   */
  function snapTimeNear(timeMs: number): number {
    const candles = host.candles()
    const first = candles[0]
    const second = candles[1]
    if (!first || !second) {
      return timeMs
    }
    const stepMs = second.timeMs - first.timeMs
    const snapped = snapTimeToCandle(timeMs)
    return Math.abs(snapped - timeMs) <= stepMs / 2 ? snapped : timeMs
  }

  /**
   * The time at a plot x, extrapolated into the whitespace outside the
   * loaded bars: the library returns null there, but a drawing must be
   * placeable anywhere on the plot (TradingView allows it), and on
   * sparse timeframes most of the plot is whitespace before the first
   * bar. The logical index still resolves there, so the time is
   * projected from the nearest bar with the series' own bar spacing.
   */
  function timeAtX(x: number): number | undefined {
    const chart = host.chart()
    if (!chart) {
      return undefined
    }
    const timeScale = chart.timeScale()
    const direct = timeScale.coordinateToTime(x)
    if (direct !== null && typeof direct === "number") {
      return direct
    }
    const logical = timeScale.coordinateToLogical(x)
    const candles = host.candles()
    if (logical === null || candles.length === 0) {
      return undefined
    }
    const first = candles[0]
    const last = candles[candles.length - 1]
    if (!first || !last) {
      return undefined
    }
    const stepMs =
      candles.length > 1 ? Math.max(1, (candles[1]?.timeMs ?? 0) - first.timeMs) : 60_000
    const index = Math.round(logical)
    if (index < 0) {
      return Math.floor((first.timeMs + index * stepMs) / 1000)
    }
    if (index >= candles.length) {
      return Math.floor((last.timeMs + (index - candles.length + 1) * stepMs) / 1000)
    }
    const bar = candles[index]
    return bar ? Math.floor(bar.timeMs / 1000) : undefined
  }

  /** `raw` skips the magnet snap: drag deltas must not snap. */
  function pixelToAnchor(x: number, y: number, raw = false): DrawingAnchor | undefined {
    const chart = host.chart()
    const series = host.series()
    if (!chart || !series) {
      return undefined
    }
    const time = timeAtX(x)
    const price = series.coordinateToPrice(y)
    if (time === undefined || price === null) {
      return undefined
    }
    // Snapping is the magnet's job alone: with the magnet off, an anchor
    // lands where the pointer is (TradingView behaves the same), which
    // also leaves the whitespace right of the last bar placeable.
    if (raw || !host.magnet()) {
      return { timeMs: time * 1000, price }
    }
    return snapAnchorToOHLC({ timeMs: snapTimeNear(time * 1000), price }, host.candles())
  }

  /**
   * The starting target/stop distance for a fresh position: a fixed
   * slice of the visible price range, so the zones open at a usable
   * size on any symbol and timeframe. The user drags from there.
   */
  function positionDefaultDistance(): number {
    const chart = host.chart()
    const series = host.series()
    if (!chart || !series) {
      return 0
    }
    const paneHeight = chart.panes()[0]?.getHeight() ?? 0
    const top = series.coordinateToPrice(0)
    const bottom = series.coordinateToPrice(paneHeight)
    if (top === null || bottom === null || paneHeight <= 0) {
      return 0
    }
    return Math.abs(top - bottom) * 0.08
  }

  function positionDefaults(
    kind: "position-long" | "position-short",
    entry: number,
  ): { targetPrice: number; stopPrice: number } {
    const distance = positionDefaultDistance()
    const direction = kind === "position-long" ? 1 : -1
    return {
      targetPrice: entry + direction * distance,
      stopPrice: entry - direction * distance,
    }
  }

  function containerPixel(event: PointerEvent): { x: number; y: number } {
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect()
    return { x: event.clientX - rect.left, y: event.clientY - rect.top }
  }

  function cancelDraft(): void {
    draft = undefined
    draftAwaitingSecondClick = false
    draftStage = 1
    draftStartPixel = undefined
    lastDraftAnchor = undefined
    applyInteractionLock()
    refreshItems()
  }

  function completeDraft(anchor: DrawingAnchor): void {
    if (!draft) {
      return
    }
    const first = draft.anchors[0]
    let finished: Drawing
    if (draft.kind === "parallel-channel") {
      // The third click never becomes an anchor: it only sets the
      // offset, so the finished channel is base line + offset.
      const second = draft.anchors[1]
      finished = {
        ...draft,
        anchors: [first, second],
        channelOffset: channelOffsetForPoint(first, second, anchor),
      }
    } else {
      // A position's second anchor only sets the box width; its price
      // stays on the entry line wherever the second click lands.
      const second: DrawingAnchor =
        draft.kind === "position-long" || draft.kind === "position-short"
          ? { timeMs: anchor.timeMs, price: first.price }
          : anchor
      finished = { ...draft, anchors: [first, second] }
    }
    draft = undefined
    draftAwaitingSecondClick = false
    draftStage = 1
    draftStartPixel = undefined
    lastDraftAnchor = undefined
    applyInteractionLock()
    host.emitAdd(finished)
    refreshItems()
  }

  /** One placement click: two-click tools finish here, the channel
   * first advances to its offset stage. */
  function advanceDraft(anchor: DrawingAnchor): void {
    if (!draft) {
      return
    }
    if (draft.kind === "parallel-channel" && draftStage === 1) {
      draft = { ...draft, anchors: [draft.anchors[0], anchor], channelOffset: 0 }
      draftStage = 2
      draftAwaitingSecondClick = true
      lastDraftAnchor = anchor
      refreshItems()
      return
    }
    completeDraft(anchor)
  }

  /** Tools whose whole geometry is one point place on the first
   * click; there is no second anchor to wait for. */
  function isSingleClickTool(
    tool: DrawingTool,
  ): tool is "horizontal-line" | "horizontal-ray" | "vertical-line" | "text" {
    return (
      tool === "horizontal-line" ||
      tool === "horizontal-ray" ||
      tool === "vertical-line" ||
      tool === "text"
    )
  }

  function placeSingleClick(tool: DrawingTool, anchor: DrawingAnchor): void {
    if (!isSingleClickTool(tool)) {
      return
    }
    host.emitAdd({
      id: crypto.randomUUID(),
      paneIndex: host.paneIndex(),
      kind: tool,
      anchors: [anchor, anchor],
      color: DEFAULT_DRAWING_COLOR,
      ...(tool === "text" ? { text: i18n.global.t("tools.drawing.newText") } : {}),
    })
    refreshItems()
  }

  function onDoubleClick(event: MouseEvent): void {
    if (!draft || !draftAwaitingSecondClick) {
      return
    }
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect()
    const anchor = pixelToAnchor(event.clientX - rect.left, event.clientY - rect.top)
    if (anchor) {
      advanceDraft(anchor)
    }
  }

  function eraseAlong(x1: number, y1: number, x2: number, y2: number): void {
    // Same coarse-pointer widening as selection: a finger wiping across
    // the chart gets the same forgiving slop as a finger tapping one.
    const tolerance = erasePointerType === "touch" || erasePointerType === "pen" ? 3 : 1
    const hits = hitTestDrawingItemsAlongSegment(hitItems, x1, y1, x2, y2, tolerance)
    for (const id of hits) {
      if (erasedThisDrag.has(id)) {
        continue
      }
      erasedThisDrag.add(id)
      host.emitRemove(id)
    }
  }

  function endErase(): void {
    // The end emit fires only for a stroke that actually started, so a
    // stray pointer-cancel outside a stroke cannot close a bracket it
    // never opened.
    if (eraseLast !== undefined) {
      host.emitEraseEnd()
    }
    eraseLast = undefined
    erasedThisDrag.clear()
  }

  function cancelBrushStroke(): void {
    brushStroke = undefined
    brushLastPixel = undefined
    applyInteractionLock()
    refreshItems()
  }

  function finishBrushStroke(): void {
    const finished = brushPreview()
    brushStroke = undefined
    brushLastPixel = undefined
    applyInteractionLock()
    if (finished) {
      host.emitAdd(finished)
    }
    refreshItems()
  }

  function onPointerDown(event: PointerEvent): void {
    if (event.button !== 0 || !host.chart()) {
      return
    }
    const { x, y } = containerPixel(event)
    const tool = activeTool()
    if (tool === "eraser") {
      // Erasing works on pixels and render items alone; no anchor is
      // needed, so it also works in the whitespace outside the bars.
      erasePointerType = event.pointerType
      eraseLast = { x, y }
      host.emitEraseStart()
      eraseAlong(x, y, x, y)
      ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
      return
    }
    // A freehand stroke follows the pointer exactly: the magnet must
    // not quantise it onto candle values.
    const anchor = pixelToAnchor(x, y, tool === "brush")
    if (!anchor) {
      return
    }
    if (tool === "brush") {
      brushStroke = { id: crypto.randomUUID(), points: [anchor] }
      brushLastPixel = { x, y }
      ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
      applyInteractionLock()
      refreshItems()
      return
    }
    if (tool !== "cursor") {
      if (isSingleClickTool(tool)) {
        placeSingleClick(tool, anchor)
        return
      }
      if (draft && draftAwaitingSecondClick) {
        advanceDraft(anchor)
        return
      }
      if (!draft) {
        draft = {
          id: crypto.randomUUID(),
          paneIndex: host.paneIndex(),
          kind: tool,
          anchors: [anchor, anchor],
          color: DEFAULT_DRAWING_COLOR,
          // A position shows its zones from the first click on, so the
          // target/stop defaults are set at creation, not at completion.
          ...(tool === "position-long" || tool === "position-short"
            ? positionDefaults(tool, anchor.price)
            : {}),
          // The schema requires the offset from the start; stage 2
          // replaces this placeholder with the real one.
          ...(tool === "parallel-channel" ? { channelOffset: 0 } : {}),
        }
        draftStartPixel = { x, y }
        ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
        applyInteractionLock()
        refreshItems()
      }
      return
    }
    // A finger needs a wider hit slop than a mouse or drawings cannot
    // be selected on the phone at all; the visuals stay the same size.
    const tolerance = event.pointerType === "touch" || event.pointerType === "pen" ? 3 : 1
    const hit = hitTestDrawingItems(hitItems, x, y, tolerance)
    if (!hit) {
      host.emitSelect(undefined)
      return
    }
    const target = host.drawings().find((drawing) => drawing.id === hit.drawingId)
    if (!target) {
      return
    }
    if (host.selectedId() !== hit.drawingId) {
      host.emitSelect(hit.drawingId)
    }
    const start = pixelToAnchor(x, y, true)
    if (!start) {
      return
    }
    drag = { id: hit.drawingId, part: hit.part, start, original: target, moved: false }
    ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
    applyInteractionLock()
  }

  function draggedDrawing(current: DrawingAnchor): Drawing | undefined {
    if (!drag) {
      return undefined
    }
    const original = drag.original
    const [first, second] = original.anchors
    const isPosition = original.kind === "position-long" || original.kind === "position-short"
    if (isPosition && drag.part === "target") {
      return { ...original, targetPrice: current.price }
    }
    if (isPosition && drag.part === "stop") {
      return { ...original, stopPrice: current.price }
    }
    if (drag.part === "offset" && original.kind === "parallel-channel") {
      // The offset handle re-derives the offset from the pointer,
      // exactly like the channel's third placement click.
      return { ...original, channelOffset: channelOffsetForPoint(first, second, current) }
    }
    if (drag.part === "body") {
      const deltaTime = current.timeMs - drag.start.timeMs
      const deltaPrice = current.price - drag.start.price
      // Bar-quantised movement is the magnet's doing, like placement.
      const shiftTime = (timeMs: number): number =>
        host.magnet() ? snapTimeNear(timeMs + deltaTime) : timeMs + deltaTime
      if (original.kind === "brush" && original.points) {
        // Every point rides the same delta, so the stroke keeps its shape.
        const points = original.points.map((point) => ({
          timeMs: shiftTime(point.timeMs),
          price: point.price + deltaPrice,
        }))
        const head = points[0]
        const tail = points[points.length - 1]
        return head && tail ? { ...original, points, anchors: [head, tail] } : original
      }
      return {
        ...original,
        anchors: [
          { timeMs: shiftTime(first.timeMs), price: first.price + deltaPrice },
          { timeMs: shiftTime(second.timeMs), price: second.price + deltaPrice },
        ],
        ...(isPosition && original.targetPrice !== undefined
          ? { targetPrice: original.targetPrice + deltaPrice }
          : {}),
        ...(isPosition && original.stopPrice !== undefined
          ? { stopPrice: original.stopPrice + deltaPrice }
          : {}),
      }
    }
    if (isPosition && drag.part === "anchor-0") {
      // The entry point moves; the far corner keeps its time and
      // follows the entry price so the box stays rectangular.
      return {
        ...original,
        anchors: [current, { timeMs: second.timeMs, price: current.price }],
      }
    }
    if (isPosition && drag.part === "anchor-1") {
      // The far corner only widens or narrows the box.
      return { ...original, anchors: [first, { timeMs: current.timeMs, price: first.price }] }
    }
    if (original.kind === "brush" && original.points) {
      // A handle moves only its own end of the stroke.
      const points = [...original.points]
      if (drag.part === "anchor-0") {
        points[0] = current
      } else if (drag.part === "anchor-1") {
        points[points.length - 1] = current
      }
      const head = points[0]
      const tail = points[points.length - 1]
      return head && tail ? { ...original, points, anchors: [head, tail] } : original
    }
    const index = drag.part === "anchor-0" ? 0 : 1
    const anchors: [DrawingAnchor, DrawingAnchor] =
      index === 0 ? [current, second] : [first, current]
    return { ...original, anchors }
  }

  function onPointerMove(event: PointerEvent): void {
    const { x, y } = containerPixel(event)
    if (eraseLast) {
      eraseAlong(eraseLast.x, eraseLast.y, x, y)
      eraseLast = { x, y }
      return
    }
    if (brushStroke && brushLastPixel) {
      if (
        Math.hypot(x - brushLastPixel.x, y - brushLastPixel.y) >= BRUSH_MIN_STEP_PX &&
        brushStroke.points.length < MAX_BRUSH_POINTS
      ) {
        const anchor = pixelToAnchor(x, y, true)
        if (anchor) {
          brushStroke.points.push(anchor)
          brushLastPixel = { x, y }
          refreshItems()
        }
      }
      return
    }
    if (draft) {
      const anchor = pixelToAnchor(x, y)
      if (anchor) {
        lastDraftAnchor = anchor
        if (draft.kind === "parallel-channel" && draftStage === 2) {
          // Stage 2 moves no anchor: the pointer only widens or
          // narrows the channel against its fixed base line.
          draft = {
            ...draft,
            channelOffset: channelOffsetForPoint(draft.anchors[0], draft.anchors[1], anchor),
          }
        } else {
          draft = { ...draft, anchors: [draft.anchors[0], anchor] }
        }
        refreshItems()
      }
      return
    }
    if (drag) {
      const anchor = pixelToAnchor(x, y, drag.part === "body")
      if (!anchor) {
        return
      }
      const updated = draggedDrawing(anchor)
      if (updated) {
        drag.moved = true
        dragOverrides.set(drag.id, updated)
        refreshItems()
      }
    }
  }

  function onPointerUp(event: PointerEvent): void {
    if (eraseLast) {
      endErase()
      return
    }
    if (brushStroke) {
      finishBrushStroke()
      return
    }
    if (draft && !draftAwaitingSecondClick) {
      const { x, y } = containerPixel(event)
      const start = draftStartPixel
      const moved = start !== undefined && Math.hypot(x - start.x, y - start.y) > 3
      if (moved) {
        const anchor = pixelToAnchor(x, y)
        if (anchor) {
          advanceDraft(anchor)
          return
        }
      }
      // A plain click: the draft stays open and the next click completes it.
      draftAwaitingSecondClick = true
      return
    }
    if (drag) {
      const updated = dragOverrides.get(drag.id)
      dragOverrides.delete(drag.id)
      const wasMoved = drag.moved
      drag = undefined
      applyInteractionLock()
      if (wasMoved && updated) {
        host.emitUpdate(updated)
      }
      refreshItems()
    }
  }

  function onPointerCancel(): void {
    endErase()
    if (brushStroke) {
      cancelBrushStroke()
    }
    if (drag) {
      dragOverrides.delete(drag.id)
      drag = undefined
      applyInteractionLock()
      refreshItems()
    }
  }

  function onKeyDown(event: KeyboardEvent): void {
    if (event.key === "Enter" && draft && draftAwaitingSecondClick && lastDraftAnchor) {
      // Enter finishes the drawing where the preview currently ends,
      // the keyboard twin of the second click.
      event.preventDefault()
      advanceDraft(lastDraftAnchor)
      return
    }
    if (event.key === "Escape") {
      if (brushStroke) {
        cancelBrushStroke()
      } else if (draft) {
        cancelDraft()
      } else if (activeTool() === "eraser") {
        // Esc leaves eraser mode, the keyboard twin of switching tools.
        host.emitToolChange("cursor")
      } else if (host.selectedId() !== undefined) {
        host.emitSelect(undefined)
      }
      return
    }
    if (event.key === "Delete" || event.key === "Backspace") {
      const selected = host.drawings().some((drawing) => drawing.id === host.selectedId())
      if (selected) {
        event.preventDefault()
        host.emitDeleteSelected()
      }
    }
  }

  function onToolChanged(): void {
    if (activeTool() === "cursor" && draft) {
      cancelDraft()
    }
    if (activeTool() !== "brush" && brushStroke) {
      cancelBrushStroke()
    }
    endErase()
    applyInteractionLock()
  }

  return {
    store,
    primitive,
    refreshItems,
    applyInteractionLock,
    cursor,
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onPointerCancel,
    onKeyDown,
    onDoubleClick,
    onToolChanged,
    timeAtX,
    snapTimeToCandle,
  }
}
