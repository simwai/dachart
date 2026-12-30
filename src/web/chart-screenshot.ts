import { err, from, ok, type Result } from "super-result"

import { FONT_FAMILY_BODY } from "./chart-theme"
import { pad2 } from "./time-format"

export interface CanvasSize {
  readonly width: number
  readonly height: number
}

export interface StackGeometry {
  readonly width: number
  readonly height: number
  /** Top-left position of each input canvas, in input order. */
  readonly offsets: readonly { readonly x: number; readonly y: number }[]
}

// Every chart in a pane shares the window's pixel ratio, so the
// canvases Lightweight Charts hands back already agree on scale and
// stack without resampling; widths differ (the main chart leaves room
// for the drawing rail), so narrower canvases sit left-aligned on the
// background rather than stretched.
export function stackScreenshotGeometry(sizes: readonly CanvasSize[]): StackGeometry {
  let width = 0
  let height = 0
  const offsets: { x: number; y: number }[] = []
  for (const size of sizes) {
    offsets.push({ x: 0, y: height })
    width = Math.max(width, size.width)
    height += size.height
  }
  return { width, height, offsets }
}

export interface BrandMarkOptions {
  /** Index of the main chart's canvas in the composited stack. */
  readonly mainIndex: number
  readonly pixelRatio: number
  readonly textColor: string
  /** The loaded Candle-D mark image, drawn left of the wordmark. */
  readonly markImage: HTMLImageElement
}

export interface BrandMarkLayout {
  readonly x: number
  readonly baselineY: number
  readonly fontPx: number
  readonly markWidthPx: number
  readonly markHeightPx: number
  readonly gapPx: number
}

const BRAND_TEXT = "DaChart"
const BRAND_LEFT_CSS_PX = 10
// The brand baseline sits above the time-axis strip the chart canvas
// carries at its bottom edge, so the mark reads as part of the plot
// area without covering candles or the axis labels.
const BRAND_BOTTOM_CSS_PX = 30
const BRAND_FONT_CSS_PX = 12
// The mark stands half again as tall as the wordmark font so the D
// carries the same visual weight as the text beside it; its width
// follows the artwork's 4:3 viewBox.
const BRAND_MARK_HEIGHT_CSS_PX = 18
const BRAND_MARK_ASPECT = 4 / 3
const BRAND_GAP_CSS_PX = 5

export function brandMarkLayout(
  geometry: StackGeometry,
  sizes: readonly CanvasSize[],
  brand: Pick<BrandMarkOptions, "mainIndex" | "pixelRatio">,
): BrandMarkLayout | undefined {
  const offset = geometry.offsets[brand.mainIndex]
  const main = sizes[brand.mainIndex]
  if (!offset || !main) {
    return undefined
  }
  const ratio = brand.pixelRatio > 0 ? brand.pixelRatio : 1
  const markHeightPx = Math.round(BRAND_MARK_HEIGHT_CSS_PX * ratio)
  return {
    x: offset.x + Math.round(BRAND_LEFT_CSS_PX * ratio),
    baselineY: offset.y + main.height - Math.round(BRAND_BOTTOM_CSS_PX * ratio),
    fontPx: Math.round(BRAND_FONT_CSS_PX * ratio),
    markWidthPx: Math.round(markHeightPx * BRAND_MARK_ASPECT),
    markHeightPx,
    gapPx: Math.round(BRAND_GAP_CSS_PX * ratio),
  }
}

function drawBrandMark(
  context: CanvasRenderingContext2D,
  layout: BrandMarkLayout,
  brand: BrandMarkOptions,
): void {
  context.save()
  context.globalAlpha = 0.85
  // The mark's base sits on the wordmark baseline, the way the D in
  // the lockup rests on the same line as the letters next to it.
  context.drawImage(
    brand.markImage,
    layout.x,
    layout.baselineY - layout.markHeightPx,
    layout.markWidthPx,
    layout.markHeightPx,
  )
  context.font = `600 ${layout.fontPx}px ${FONT_FAMILY_BODY}`
  context.textAlign = "left"
  context.textBaseline = "alphabetic"
  context.fillStyle = brand.textColor
  context.fillText(BRAND_TEXT, layout.x + layout.markWidthPx + layout.gapPx, layout.baselineY)
  context.restore()
}

export function screenshotFilename(symbolId: string, timeframe: string, now: Date): string {
  const stamp =
    `${now.getFullYear()}${pad2(now.getMonth() + 1)}${pad2(now.getDate())}` +
    `-${pad2(now.getHours())}${pad2(now.getMinutes())}`
  return `${symbolId}-${timeframe}-${stamp}.png`
}

// simplify: only the chart canvases are composited, so the HTML
// overlays (legends, data window, stack-move arrows) never reach the
// image. Ceiling: the export shows the plotted chart exactly as the
// library renders it, without its chrome. Upgrade path: render the
// overlays into the composite (a DOM-to-image pass over the pane
// element) if an export ever needs to read like the live screen.
export function compositePaneCanvases(
  canvases: readonly HTMLCanvasElement[],
  background: string,
  brand?: BrandMarkOptions,
): HTMLCanvasElement | undefined {
  const sizes = canvases.map((canvas) => ({ width: canvas.width, height: canvas.height }))
  const geometry = stackScreenshotGeometry(sizes)
  if (geometry.width === 0 || geometry.height === 0) {
    return undefined
  }
  const composite = document.createElement("canvas")
  composite.width = geometry.width
  composite.height = geometry.height
  const context = composite.getContext("2d")
  if (!context) {
    return undefined
  }
  context.fillStyle = background
  context.fillRect(0, 0, geometry.width, geometry.height)
  canvases.forEach((canvas, index) => {
    const offset = geometry.offsets[index]
    if (offset) {
      context.drawImage(canvas, offset.x, offset.y)
    }
  })
  // The brand is drawn onto the composite because this path never
  // sees the page's HTML: the in-chart brand element the live page
  // shows (and the MCP render captures) cannot reach a canvas-only
  // export any other way.
  if (brand) {
    const layout = brandMarkLayout(geometry, sizes, brand)
    if (layout) {
      drawBrandMark(context, layout, brand)
    }
  }
  return composite
}

export async function downloadCanvasPng(
  canvas: HTMLCanvasElement,
  filename: string,
): Promise<Result<void, Error>> {
  const blob = await from(
    new Promise<Blob | null>((resolve) => {
      canvas.toBlob(resolve, "image/png")
    }),
  )
  if (!blob.ok) {
    return err(blob.error)
  }
  if (blob.value === null) {
    return err(new Error("The browser could not encode the chart image as PNG."))
  }
  const url = URL.createObjectURL(blob.value)
  const anchor = document.createElement("a")
  anchor.href = url
  anchor.download = filename
  anchor.click()
  // The object URL only has to survive the click's hand-off to the
  // download manager; revoking on the next tick keeps it alive for
  // exactly that and no longer.
  setTimeout(() => {
    URL.revokeObjectURL(url)
  }, 0)
  return ok(undefined)
}
