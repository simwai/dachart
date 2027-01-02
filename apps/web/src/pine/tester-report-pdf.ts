import { type PineRunResult } from '@dachart/shared/pine-run-result.interface.js'
import type { StrategyMetrics } from '@dachart/shared/strategy-metrics.interface.js'
import { formatNumber as formatLocaleNumber, i18n } from '../i18n'
import { formatIsoMinute } from '../utils/format/time-format'
import { testerDisclosureRows, testerSummaryRows, testerTradeColumns } from './tester-export.js'
import { type TesterExportContext } from './tester-export-context.interface.js'

// The report PDF is the document a run travels as once it leaves the
// screen, so it is laid out like one: a title block that says what the
// run is, a headline strip, the equity curve drawn as vectors, ruled
// tables whose headers repeat across pages, and a footer with page
// numbers. It renders exactly the rows the CSV export carries -- the
// summary, disclosure and trade builders in tester-export.ts are the
// single source for the data; this module only decides where ink goes.
//
// The writer stays hand-rolled (see tester-export.ts for why no PDF
// library): core Helvetica is the one family every viewer ships, and
// no font binary is bundled with the app to embed instead. Streams
// stay uncompressed so the report's text remains greppable in the
// file, the property the disclosure blocks rely on for verification.

const PAGE_WIDTH = 595
const PAGE_HEIGHT = 842
const MARGIN = 48
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN * 2
const TOP_FIRST_PAGE = 34
const TOP_NEXT_PAGE = 40
const BOTTOM_LIMIT = PAGE_HEIGHT - 58

// Print palette: the app's quiet anthracite and desaturated violet,
// moved to a white page. The accent is spent on rules, the curve and
// small markers only; long and short keep the app's green and red,
// darkened a step so they hold up on paper.
const INK: Rgb = [0.13, 0.13, 0.19]
const MUTED: Rgb = [0.42, 0.42, 0.5]
const ACCENT: Rgb = [0.42, 0.34, 0.64]
const HAIRLINE: Rgb = [0.84, 0.84, 0.88]
const ZEBRA: Rgb = [0.965, 0.965, 0.98]
const BLOCK_FILL: Rgb = [0.955, 0.95, 0.975]
const BAND_FILL: Rgb = [0.16, 0.16, 0.22]
const CURVE_FILL: Rgb = [0.925, 0.905, 0.965]
const LONG: Rgb = [0.13, 0.48, 0.31]
const SHORT: Rgb = [0.68, 0.22, 0.3]
const WHITE: Rgb = [1, 1, 1]

type Rgb = readonly [number, number, number]

const FONT_REGULAR = 'F1'
const FONT_BOLD = 'F2'

// ---------------------------------------------------------------------------
// Text encoding and measurement
// ---------------------------------------------------------------------------

// Unicode code points whose WinAnsi byte differs from the code point.
// Latin-1 characters (U+00A0..U+00FF) share their byte value and need
// no entry; anything unmapped prints as "?", as the old writer did.
const WIN_ANSI_SPECIALS = new Map<number, number>([
  [0x20ac, 0x80], // €
  [0x201a, 0x82], // ‚
  [0x0192, 0x83], // ƒ
  [0x201e, 0x84], // „
  [0x2026, 0x85], // …
  [0x2020, 0x86], // †
  [0x2021, 0x87], // ‡
  [0x02c6, 0x88], // ˆ
  [0x2030, 0x89], // ‰
  [0x0160, 0x8a], // Š
  [0x2039, 0x8b], // ‹
  [0x0152, 0x8c], // Œ
  [0x017d, 0x8e], // Ž
  [0x2018, 0x91], // '
  [0x2019, 0x92], // '
  [0x201c, 0x93], // "
  [0x201d, 0x94], // "
  [0x2022, 0x95], // •
  [0x2013, 0x96], // –
  [0x2014, 0x97], // —
  [0x02dc, 0x98], // ˜
  [0x2122, 0x99], // ™
  [0x0161, 0x9a], // š
  [0x203a, 0x9b], // ›
  [0x0153, 0x9c], // œ
  [0x017e, 0x9e], // ž
  [0x0178, 0x9f], // Ÿ
])

function winAnsiByte(char: string): number {
  const code = char.codePointAt(0) ?? 63
  if (code >= 32 && code <= 126) {
    return code
  }
  if (code >= 0xa0 && code <= 0xff) {
    return code
  }
  return WIN_ANSI_SPECIALS.get(code) ?? 63
}

// Escapes a string for a PDF literal: structural characters get a
// backslash, non-ASCII bytes become octal escapes, so the assembled
// document stays one byte per character and offsets stay exact.
function pdfEscapeText(text: string): string {
  let escaped = ''
  for (const char of text) {
    const byte = winAnsiByte(char)
    if (byte === 92 || byte === 40 || byte === 41) {
      escaped += `\\${char}`
    } else if (byte >= 32 && byte <= 126) {
      escaped += char
    } else {
      escaped += `\\${byte.toString(8).padStart(3, '0')}`
    }
  }
  return escaped
}

// Adobe's published Helvetica AFM widths, units per 1000, indexed by
// WinAnsi code 32..255. Bold shares these widths for the digits and
// punctuation the right-aligned values are made of, which is where
// measurement has to be exact; headings are left-aligned and never
// measured against an edge.
const HELVETICA_WIDTHS: readonly number[] = [
  278,
  278,
  355,
  556,
  556,
  889,
  667,
  222,
  333,
  333,
  389,
  584,
  278,
  333,
  278,
  278, // 32-47
  556,
  556,
  556,
  556,
  556,
  556,
  556,
  556,
  556,
  556,
  278,
  278,
  584,
  584,
  584,
  556, // 48-63
  1015,
  667,
  667,
  722,
  722,
  667,
  611,
  778,
  722,
  278,
  500,
  667,
  556,
  833,
  722,
  778, // 64-79
  667,
  778,
  722,
  667,
  611,
  722,
  667,
  944,
  667,
  667,
  611,
  278,
  278,
  278,
  469,
  556, // 80-95
  222,
  556,
  556,
  500,
  556,
  556,
  278,
  556,
  556,
  222,
  222,
  500,
  222,
  833,
  556,
  556, // 96-111
  556,
  556,
  333,
  500,
  278,
  556,
  500,
  722,
  500,
  500,
  500,
  333,
  260,
  333,
  584,
  556, // 112-127
  556,
  556,
  222,
  556,
  333,
  1000,
  556,
  556,
  333,
  1000,
  667,
  333,
  1000,
  556,
  611,
  556, // 128-143
  556,
  222,
  222,
  333,
  333,
  350,
  556,
  1000,
  333,
  1000,
  500,
  333,
  944,
  556,
  500,
  667, // 144-159
  278,
  333,
  556,
  556,
  556,
  556,
  556,
  556,
  556,
  737,
  370,
  556,
  584,
  333,
  737,
  333, // 160-175
  400,
  584,
  333,
  333,
  333,
  556,
  537,
  278,
  333,
  333,
  365,
  556,
  834,
  834,
  834,
  611, // 176-191
  667,
  667,
  667,
  667,
  667,
  667,
  1000,
  722,
  667,
  667,
  667,
  667,
  278,
  278,
  278,
  278, // 192-207
  722,
  722,
  778,
  778,
  778,
  778,
  778,
  584,
  778,
  722,
  722,
  722,
  722,
  667,
  667,
  611, // 208-223
  556,
  556,
  556,
  556,
  556,
  556,
  889,
  500,
  556,
  556,
  556,
  556,
  278,
  278,
  278,
  278, // 224-239
  556,
  556,
  556,
  556,
  556,
  556,
  556,
  584,
  611,
  556,
  556,
  556,
  556,
  500,
  556,
  500, // 240-255
]

function textWidth(text: string, size: number): number {
  let units = 0
  for (const char of text) {
    units += HELVETICA_WIDTHS[winAnsiByte(char) - 32] ?? 556
  }
  return (units / 1000) * size
}

function truncateToWidth(text: string, size: number, maxWidth: number): string {
  if (textWidth(text, size) <= maxWidth) {
    return text
  }
  const ellipsis = '…'
  let kept = text
  while (kept.length > 0 && textWidth(kept + ellipsis, size) > maxWidth) {
    kept = kept.slice(0, -1)
  }
  return kept + ellipsis
}

function wrapToWidth(text: string, size: number, maxWidth: number): string[] {
  const words = text.split(/\s+/).filter((word) => word !== '')
  const lines: string[] = []
  let current = ''
  for (const word of words) {
    const candidate = current === '' ? word : `${current} ${word}`
    if (textWidth(candidate, size) <= maxWidth || current === '') {
      current = candidate
    } else {
      lines.push(current)
      current = word
    }
  }
  if (current !== '') {
    lines.push(current)
  }
  return lines.length > 0 ? lines : ['']
}

// ---------------------------------------------------------------------------
// Page builder: layout runs top-down, emission converts to PDF's
// bottom-up coordinates in exactly one place.
// ---------------------------------------------------------------------------

interface TextOptions {
  readonly font?: string
  readonly size: number
  readonly color?: Rgb
  readonly align?: 'left' | 'right' | 'center'
  readonly charSpacing?: number
}

class PageBuilder {
  readonly ops: string[] = []

  private rgb(color: Rgb): string {
    return `${color[0]} ${color[1]} ${color[2]}`
  }

  text(text: string, x: number, top: number, options: TextOptions): void {
    const size = options.size
    let startX = x
    if (options.align === 'right') {
      startX = x - textWidth(text, size)
    } else if (options.align === 'center') {
      startX = x - textWidth(text, size) / 2
    }
    const y = PAGE_HEIGHT - top
    const spacing = options.charSpacing === undefined ? '' : `${options.charSpacing} Tc `
    this.ops.push(
      `BT /${options.font ?? FONT_REGULAR} ${size} Tf ${this.rgb(options.color ?? INK)} rg ` +
        `${spacing}1 0 0 1 ${round(startX)} ${round(y)} Tm (${pdfEscapeText(text)}) Tj ET`,
    )
  }

  rect(x: number, top: number, width: number, height: number, color: Rgb): void {
    const y = PAGE_HEIGHT - top - height
    this.ops.push(
      `${this.rgb(color)} rg ${round(x)} ${round(y)} ${round(width)} ${round(height)} re f`,
    )
  }

  line(x1: number, top1: number, x2: number, top2: number, width: number, color: Rgb): void {
    this.ops.push(
      `${this.rgb(color)} RG ${width} w ${round(x1)} ${round(PAGE_HEIGHT - top1)} m ` +
        `${round(x2)} ${round(PAGE_HEIGHT - top2)} l S`,
    )
  }

  path(points: ReadonlyArray<readonly [number, number]>, width: number, color: Rgb): void {
    if (points.length < 2) {
      return
    }
    const [first, ...rest] = points
    if (first === undefined) {
      return
    }
    let op = `${this.rgb(color)} RG ${width} w ${round(first[0])} ${round(PAGE_HEIGHT - first[1])} m`
    for (const [x, top] of rest) {
      op += ` ${round(x)} ${round(PAGE_HEIGHT - top)} l`
    }
    this.ops.push(`${op} S`)
  }

  filledPath(points: ReadonlyArray<readonly [number, number]>, color: Rgb): void {
    if (points.length < 2) {
      return
    }
    const [first, ...rest] = points
    if (first === undefined) {
      return
    }
    let op = `${this.rgb(color)} rg ${round(first[0])} ${round(PAGE_HEIGHT - first[1])} m`
    for (const [x, top] of rest) {
      op += ` ${round(x)} ${round(PAGE_HEIGHT - top)} l`
    }
    this.ops.push(`${op} f`)
  }
}

function round(value: number): number {
  return Math.round(value * 100) / 100
}

// ---------------------------------------------------------------------------
// Document layout
// ---------------------------------------------------------------------------

class ReportLayout {
  readonly pages: PageBuilder[] = []
  private page: PageBuilder
  private cursor = TOP_FIRST_PAGE

  constructor(private readonly context: TesterExportContext) {
    this.page = new PageBuilder()
    this.pages.push(this.page)
  }

  private newPage(): void {
    this.page = new PageBuilder()
    this.pages.push(this.page)
    this.cursor = TOP_NEXT_PAGE
    // Continuation pages carry a slim header so a detached page still
    // says which run it belongs to.
    this.page.text(this.context.strategyName, MARGIN, this.cursor + 8, {
      size: 8,
      color: MUTED,
    })
    this.page.text('DaChart', PAGE_WIDTH - MARGIN, this.cursor + 8, {
      size: 8,
      color: MUTED,
      align: 'right',
    })
    this.cursor += 16
    this.page.line(MARGIN, this.cursor, PAGE_WIDTH - MARGIN, this.cursor, 0.6, HAIRLINE)
    this.cursor += 14
  }

  ensureSpace(height: number): void {
    if (this.cursor + height > BOTTOM_LIMIT) {
      this.newPage()
    }
  }

  gap(height: number): void {
    this.cursor += height
  }

  sectionHeading(label: string): void {
    this.ensureSpace(30)
    this.gap(6)
    this.page.text(label, MARGIN, this.cursor + 11, { font: FONT_BOLD, size: 11 })
    this.cursor += 16
    this.page.line(MARGIN, this.cursor, PAGE_WIDTH - MARGIN, this.cursor, 0.6, HAIRLINE)
    this.cursor += 8
  }

  header(): void {
    this.page.text('DACHART', MARGIN, this.cursor + 13, {
      font: FONT_BOLD,
      size: 12.5,
      color: ACCENT,
      charSpacing: 1.6,
    })
    this.page.text(
      i18n.global.t('results.sections.tester').toUpperCase(),
      PAGE_WIDTH - MARGIN,
      this.cursor + 13,
      {
        size: 8,
        color: MUTED,
        align: 'right',
        charSpacing: 1.2,
      },
    )
    this.cursor += 22
    this.page.line(MARGIN, this.cursor, PAGE_WIDTH - MARGIN, this.cursor, 1.6, ACCENT)
    this.cursor += 18
  }

  titleBlock(): void {
    const t = (key: string): string => i18n.global.t(key)
    const notSupplied = t('results.export.notSupplied')
    const top = this.cursor
    const height = 76
    this.page.rect(MARGIN, top, CONTENT_WIDTH, height, BLOCK_FILL)
    this.page.rect(MARGIN, top, 3, height, ACCENT)
    this.page.text(
      truncateToWidth(this.context.strategyName, 16, CONTENT_WIDTH - 36),
      MARGIN + 16,
      top + 25,
      { font: FONT_BOLD, size: 16 },
    )
    const meta: ReadonlyArray<readonly [string, string]> = [
      [t('results.export.symbol'), this.context.symbolId ?? notSupplied],
      [t('results.export.source'), this.context.source ?? notSupplied],
      [t('results.export.timeframe'), this.context.timeframe ?? notSupplied],
      [t('results.export.exportedUtc'), formatIsoMinute(this.context.exportedAt.getTime())],
    ]
    const cellWidth = (CONTENT_WIDTH - 32) / meta.length
    for (const [index, [label, value]] of meta.entries()) {
      const x = MARGIN + 16 + index * cellWidth
      this.page.text(label.toUpperCase(), x, top + 48, {
        size: 6.8,
        color: MUTED,
        charSpacing: 0.6,
      })
      this.page.text(truncateToWidth(value, 9.5, cellWidth - 10), x, top + 64, {
        font: FONT_BOLD,
        size: 9.5,
      })
    }
    this.cursor += height + 14
  }

  headlineStrip(metrics: StrategyMetrics): void {
    const t = (key: string): string => i18n.global.t(key)
    const rows = new Map(
      testerSummaryRows(metrics, this.context).map((row) => [row.label, row.value]),
    )
    const cells: ReadonlyArray<readonly [string, string, Rgb]> = [
      [
        t('results.export.summaryLabels.netProfit'),
        rows.get(t('results.export.summaryLabels.netProfit')) ?? '',
        metrics.netProfit > 0 ? LONG : metrics.netProfit < 0 ? SHORT : INK,
      ],
      [
        t('results.export.summaryLabels.maxDrawdown'),
        rows.get(t('results.export.summaryLabels.maxDrawdown')) ?? '',
        INK,
      ],
      [
        t('results.export.summaryLabels.profitFactor'),
        rows.get(t('results.export.summaryLabels.profitFactor')) ?? '',
        INK,
      ],
      [
        t('results.export.summaryLabels.totalClosedTrades'),
        rows.get(t('results.export.summaryLabels.totalClosedTrades')) ?? '',
        INK,
      ],
    ]
    const cellWidth = CONTENT_WIDTH / cells.length
    for (const [index, [label, value, color]] of cells.entries()) {
      const x = MARGIN + index * cellWidth
      this.page.text(label.toUpperCase(), x, this.cursor + 8, {
        size: 6.8,
        color: MUTED,
        charSpacing: 0.6,
      })
      this.page.text(truncateToWidth(value, 14.5, cellWidth - 10), x, this.cursor + 27, {
        font: FONT_BOLD,
        size: 14.5,
        color,
      })
      if (index > 0) {
        this.page.line(x - 12, this.cursor + 2, x - 12, this.cursor + 28, 0.6, HAIRLINE)
      }
    }
    this.cursor += 36
    this.page.line(MARGIN, this.cursor, PAGE_WIDTH - MARGIN, this.cursor, 0.6, HAIRLINE)
    this.cursor += 6
  }

  equityCurve(result: PineRunResult): void {
    const points = result.equity
    if (points.length < 2) {
      return
    }
    this.sectionHeading(i18n.global.t('results.export.equityCurve'))
    const chartTop = this.cursor
    const chartHeight = 112
    const plotX = MARGIN + 42
    const plotWidth = CONTENT_WIDTH - 42
    const values = points.map((point) => point.equity)
    let min = Math.min(...values)
    let max = Math.max(...values)
    if (max - min < 1e-9) {
      min -= 1
      max += 1
    }
    const pad = (max - min) * 0.08
    min -= pad
    max += pad
    const yOf = (value: number): number =>
      chartTop + chartHeight - ((value - min) / (max - min)) * chartHeight
    for (let step = 0; step <= 3; step += 1) {
      const value = min + ((max - min) * step) / 3
      const y = yOf(value)
      this.page.line(plotX, y, plotX + plotWidth, y, 0.5, HAIRLINE)
      this.page.text(formatLocaleNumber(value, { maximumFractionDigits: 0 }), plotX - 6, y + 2.5, {
        size: 7,
        color: MUTED,
        align: 'right',
      })
    }
    const firstTime = points[0]?.timeMs ?? 0
    const lastTime = points[points.length - 1]?.timeMs ?? firstTime
    const span = Math.max(1, lastTime - firstTime)
    const stride = Math.max(1, Math.ceil(points.length / 600))
    const sampled = points.filter((_, index) => index % stride === 0 || index === points.length - 1)
    const coords = sampled.map(
      (point) =>
        [plotX + ((point.timeMs - firstTime) / span) * plotWidth, yOf(point.equity)] as const,
    )
    const last = coords[coords.length - 1]
    if (last !== undefined) {
      this.page.filledPath(
        [...coords, [last[0], chartTop + chartHeight], [plotX, chartTop + chartHeight]],
        CURVE_FILL,
      )
    }
    this.page.path(coords, 1.3, ACCENT)
    this.cursor = chartTop + chartHeight + 6
    this.page.text(formatIsoMinute(firstTime), plotX, this.cursor + 7, { size: 7, color: MUTED })
    this.page.text(formatIsoMinute(lastTime), plotX + plotWidth, this.cursor + 7, {
      size: 7,
      color: MUTED,
      align: 'right',
    })
    this.cursor += 14
  }

  summary(metrics: StrategyMetrics): void {
    this.sectionHeading(i18n.global.t('results.export.summary'))
    const rows = testerSummaryRows(metrics, this.context)
    const rowHeight = 15.5
    // The gap between the two halves is what keeps a long left-hand
    // value from sitting on the right-hand label; 20 pt is the
    // smallest gap that survives the widest values the tester emits.
    const half = (CONTENT_WIDTH - 20) / 2
    for (let index = 0; index < rows.length; index += 2) {
      this.ensureSpace(rowHeight)
      const pair = rows.slice(index, index + 2)
      for (const [side, row] of pair.entries()) {
        const x = MARGIN + side * (half + 20)
        this.page.text(truncateToWidth(row.label, 8.5, half - 96), x, this.cursor + 10.5, {
          size: 8.5,
          color: MUTED,
        })
        this.page.text(row.value, x + half, this.cursor + 10.5, {
          font: FONT_BOLD,
          size: 9,
          align: 'right',
        })
      }
      this.page.line(
        MARGIN,
        this.cursor + rowHeight,
        PAGE_WIDTH - MARGIN,
        this.cursor + rowHeight,
        0.5,
        HAIRLINE,
      )
      this.cursor += rowHeight
    }
    this.cursor += 6
  }

  disclosure(result: PineRunResult): void {
    this.sectionHeading(i18n.global.t('results.export.disclosure'))
    const rows = testerDisclosureRows(result, this.context)
    const itemWidth = 148
    const valueX = MARGIN + itemWidth + 10
    const valueWidth = CONTENT_WIDTH - itemWidth - 10
    let block: string | undefined
    for (const row of rows) {
      const valueLines = wrapToWidth(row.value, 8.5, valueWidth)
      const rowHeight = Math.max(13, valueLines.length * 10.8 + 3)
      if (row.block !== block) {
        block = row.block
        this.ensureSpace(16 + rowHeight)
        this.gap(4)
        this.page.rect(MARGIN, this.cursor + 2.5, 5, 5, ACCENT)
        this.page.text(block, MARGIN + 10, this.cursor + 9.5, { font: FONT_BOLD, size: 9.5 })
        this.cursor += 15
      }
      this.ensureSpace(rowHeight)
      this.page.text(truncateToWidth(row.item, 8.5, itemWidth), MARGIN, this.cursor + 9.5, {
        size: 8.5,
        color: MUTED,
      })
      for (const [lineIndex, line] of valueLines.entries()) {
        this.page.text(line, valueX, this.cursor + 9.5 + lineIndex * 10.8, { size: 8.5 })
      }
      this.cursor += rowHeight
    }
    this.cursor += 6
  }

  trades(result: PineRunResult): void {
    const t = (key: string): string => i18n.global.t(key)
    this.sectionHeading(t('results.export.trades'))
    if (result.trades.length === 0) {
      this.page.text(t('results.export.noClosedTrades'), MARGIN, this.cursor + 10, {
        size: 8.5,
        color: MUTED,
      })
      this.cursor += 16
      return
    }
    const hasFunding = this.context.fundingByTrade !== undefined
    const columns = testerTradeColumns()
    const headers = hasFunding ? [...columns, t('results.export.columns.funding')] : [...columns]
    const widths = hasFunding
      ? [80, 80, 40, 62, 62, 46, 20, 52, 57]
      : [88, 88, 42, 66, 66, 50, 22, 77]
    const starts: number[] = []
    let acc = MARGIN
    for (const width of widths) {
      starts.push(acc)
      acc += width
    }
    const headerHeight = 16
    const rowHeight = 13.5
    const drawHeader = (): void => {
      this.page.rect(MARGIN, this.cursor, CONTENT_WIDTH, headerHeight, BAND_FILL)
      for (const [column, header] of headers.entries()) {
        const x = starts[column] ?? MARGIN
        const width = widths[column] ?? 0
        const rightAligned = column >= 3
        this.page.text(
          truncateToWidth(header, 7.5, width - 8),
          rightAligned ? x + width - 5 : x + 5,
          this.cursor + 11,
          {
            font: FONT_BOLD,
            size: 7.5,
            color: WHITE,
            align: rightAligned ? 'right' : 'left',
          },
        )
      }
      this.cursor += headerHeight
    }
    this.ensureSpace(headerHeight + rowHeight)
    drawHeader()
    for (const [index, trade] of result.trades.entries()) {
      if (this.cursor + rowHeight > BOTTOM_LIMIT) {
        this.newPage()
        drawHeader()
      }
      if (index % 2 === 1) {
        this.page.rect(MARGIN, this.cursor, CONTENT_WIDTH, rowHeight, ZEBRA)
      }
      const funding = this.context.fundingByTrade?.[index]
      const cells: ReadonlyArray<readonly [string, 'left' | 'right', Rgb]> = [
        [formatIsoMinute(trade.entryTimeMs), 'left', INK],
        [formatIsoMinute(trade.exitTimeMs), 'left', INK],
        [trade.direction === 'long' ? 'Long' : 'Short', 'left', INK],
        [
          formatLocaleNumber(trade.entryPrice, {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          }),
          'right',
          INK,
        ],
        [
          formatLocaleNumber(trade.exitPrice, {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          }),
          'right',
          INK,
        ],
        [
          formatLocaleNumber(trade.qty, { minimumFractionDigits: 4, maximumFractionDigits: 4 }),
          'right',
          INK,
        ],
        ['', 'right', INK],
        [
          formatLocaleNumber(trade.pnl, { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
          'right',
          trade.pnl > 0 ? LONG : trade.pnl < 0 ? SHORT : INK,
        ],
      ]
      const allCells = hasFunding
        ? [
            ...cells,
            [
              funding === undefined || funding === null
                ? t('results.export.na')
                : formatLocaleNumber(funding, {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  }),
              'right',
              INK,
            ] as const,
          ]
        : cells
      for (const [column, [value, align, color]] of allCells.entries()) {
        const x = starts[column] ?? MARGIN
        const width = widths[column] ?? 0
        if (column === 2) {
          this.page.rect(
            x + 5,
            this.cursor + 4.8,
            4.5,
            4.5,
            trade.direction === 'long' ? LONG : SHORT,
          )
          this.page.text(value, x + 13, this.cursor + 9.8, { size: 8 })
          continue
        }
        this.page.text(
          truncateToWidth(value, 8, width - 8),
          align === 'right' ? x + width - 5 : x + 5,
          this.cursor + 9.8,
          { size: 8, color },
        )
      }
      this.page.line(
        MARGIN,
        this.cursor + rowHeight,
        PAGE_WIDTH - MARGIN,
        this.cursor + rowHeight,
        0.5,
        HAIRLINE,
      )
      this.cursor += rowHeight
    }
    this.cursor += 6
  }

  footers(): void {
    const total = this.pages.length
    const left = i18n.global.t('results.export.title')
    for (const [index, page] of this.pages.entries()) {
      const top = PAGE_HEIGHT - 44
      page.line(MARGIN, top, PAGE_WIDTH - MARGIN, top, 0.6, HAIRLINE)
      page.text(left, MARGIN, top + 13, { size: 7.5, color: MUTED })
      page.text(
        i18n.global.t('results.export.page', { page: index + 1, total }),
        PAGE_WIDTH - MARGIN,
        top + 13,
        { size: 7.5, color: MUTED, align: 'right' },
      )
    }
  }
}

// ---------------------------------------------------------------------------
// Assembly: objects, cross-reference table, document info. The layout
// above only produces per-page content streams; everything PDF-shaped
// is confined to this function.
// ---------------------------------------------------------------------------

export function buildTesterReportPdf(
  result: PineRunResult,
  metrics: StrategyMetrics,
  context: TesterExportContext,
): Uint8Array<ArrayBuffer> {
  const layout = new ReportLayout(context)
  layout.header()
  layout.titleBlock()
  layout.headlineStrip(metrics)
  layout.equityCurve(result)
  layout.summary(metrics)
  layout.disclosure(result)
  layout.trades(result)
  layout.footers()

  const title = i18n.global.t('results.export.reportTitle', { name: context.strategyName })
  const objects: string[] = []
  // Object ids: 1 catalog, 2 pages, 3/4 fonts, 5 info, then page and
  // content pairs from 6 on.
  let nextId = 6
  const pageIds: number[] = []
  const contentIds: number[] = []
  // eslint-disable-next-line @typescript-eslint/prefer-for-of -- page counter: ids are allocated per page here; the pages themselves are read in the entries() loop below
  for (let page = 0; page < layout.pages.length; page += 1) {
    pageIds.push(nextId)
    nextId += 1
    contentIds.push(nextId)
    nextId += 1
  }
  objects[1] = `<< /Type /Catalog /Pages 2 0 R >>`
  objects[2] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`
  objects[3] = `<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>`
  objects[4] = `<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>`
  objects[5] = `<< /Title (${pdfEscapeText(title)}) /Creator (DaChart) /Producer (DaChart) >>`
  for (const [pageIndex, page] of layout.pages.entries()) {
    const pageId = pageIds[pageIndex] ?? 0
    const contentId = contentIds[pageIndex] ?? 0
    const content = page.ops.join('\n')
    objects[pageId] =
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}] ` +
      `/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentId} 0 R >>`
    objects[contentId] = content
  }
  let pdf = '%PDF-1.4\n'
  const offsets: number[] = [0]
  for (let id = 1; id < nextId; id += 1) {
    offsets[id] = pdf.length
    const body = objects[id] ?? ''
    if (contentIds.includes(id)) {
      pdf += `${id} 0 obj\n<< /Length ${body.length} >>\nstream\n${body}\nendstream\nendobj\n`
    } else {
      pdf += `${id} 0 obj\n${body}\nendobj\n`
    }
  }
  const xrefStart = pdf.length
  pdf += `xref\n0 ${nextId}\n`
  pdf += '0000000000 65535 f \n'
  for (let id = 1; id < nextId; id += 1) {
    pdf += `${String(offsets[id] ?? 0).padStart(10, '0')} 00000 n \n`
  }
  pdf += `trailer\n<< /Size ${nextId} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`
  const bytes = new Uint8Array(pdf.length)
  for (let index = 0; index < pdf.length; index += 1) {
    bytes[index] = pdf.charCodeAt(index) & 0xff
  }
  return bytes
}
