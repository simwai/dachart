import { activeChartTheme } from '../utils/chart/chart-theme'

// The two candidate inks for text on a coloured tag: the theme's
// accent ink (the dark tone styles.css sets on its own light accent
// fill, --color-accent-ink) and white. A tag whose script named no
// text colour takes whichever of the two contrasts more with its
// fill: the trade-marker palette (Simon's Pine template colours)
// is light enough that the old unconditional white sat between
// 1.3:1 and 2.4:1 on it, far under the 4.5:1 AA floor for text
// this size, where the ink reaches 7:1 and above. A colour the
// parser cannot read keeps the old white default rather than
// guessing at a script's intent.
const INK_TEXT = '#17141f'
const PAPER_TEXT = '#ffffff'

interface Rgb {
  readonly r: number
  readonly g: number
  readonly b: number
}

function parseHex(text: string): Rgb | undefined {
  const match = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.exec(text)
  const digits = match?.[1]
  if (digits === undefined) {
    return undefined
  }
  const full = digits.length <= 4 ? [...digits].map((digit) => digit + digit).join('') : digits
  const channel = (at: number): number => Number.parseInt(full.slice(at, at + 2), 16)
  const rgb = { r: channel(0), g: channel(2), b: channel(4) }
  if (full.length === 8) {
    return overBackground(rgb, channel(6) / 255)
  }
  return rgb
}

function parseRgbFunction(text: string): Rgb | undefined {
  const match =
    /^rgba?\(\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)\s*(?:,\s*(\d+(?:\.\d+)?|\d+(?:\.\d+)?%)\s*)?\)$/.exec(
      text,
    )
  if (!match) {
    return undefined
  }
  const rgb = {
    r: Number(match[1]),
    g: Number(match[2]),
    b: Number(match[3]),
  }
  const alphaRaw = match[4]
  if (alphaRaw === undefined) {
    return rgb
  }
  const alpha = alphaRaw.endsWith('%') ? Number(alphaRaw.slice(0, -1)) / 100 : Number(alphaRaw)
  return overBackground(rgb, alpha)
}

// A translucent fill paints over the chart's background, so its
// effective colour for contrast is the composite of the two.
function overBackground(foreground: Rgb, alpha: number): Rgb {
  const behind = parseHex(activeChartTheme().background) ?? { r: 0, g: 0, b: 0 }
  const mix = (front: number, back: number): number =>
    Math.round(front * alpha + back * (1 - alpha))
  return {
    r: mix(foreground.r, behind.r),
    g: mix(foreground.g, behind.g),
    b: mix(foreground.b, behind.b),
  }
}

function parseColor(raw: string): Rgb | undefined {
  const text = raw.trim()
  return parseHex(text) ?? parseRgbFunction(text)
}

function luminance({ r, g, b }: Rgb): number {
  const linear = (channel: number): number => {
    const srgb = channel / 255
    return srgb <= 0.03928 ? srgb / 12.92 : Math.pow((srgb + 0.055) / 1.055, 2.4)
  }
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)
}

/** The WCAG contrast ratio between two CSS colours; 0 when either is unreadable. */
export function contrastRatio(first: string, second: string): number {
  const a = parseColor(first)
  const b = parseColor(second)
  if (a === undefined || b === undefined) {
    return 0
  }
  const lighter = Math.max(luminance(a), luminance(b))
  const darker = Math.min(luminance(a), luminance(b))
  return (lighter + 0.05) / (darker + 0.05)
}

/** The readable text colour on a tag filled with `fill`. */
export function readableTextOn(fill: string): string {
  if (parseColor(fill) === undefined) {
    return PAPER_TEXT
  }
  return contrastRatio(fill, INK_TEXT) >= contrastRatio(fill, PAPER_TEXT) ? INK_TEXT : PAPER_TEXT
}
