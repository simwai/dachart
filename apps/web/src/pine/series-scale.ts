import { type PineCandle } from "@dachart/shared/pine-candle.js"
import { type PineSeriesView } from "@dachart/shared/pine-series-view.js"

/**
 * Scale assignment for one pane surface: which price scale each of a
 * study's plots attaches to, whether its last value earns a chip on
 * that scale, and whether it may stretch the scale's autoscale range.
 *
 * The engine reports no scale information, so the assignment is
 * derived from what the chart can see: the script's declared scale
 * (parsed from its declaration, the only place Pine states it) and
 * the magnitudes the plots actually take next to the pane's own price
 * range. A plot whose recent values live near the price range shares
 * the price scale; a plot living somewhere else entirely (a stale
 * strategy level far from the market, a count, a percentage) must not
 * stretch the price scale or park its value on the price axis --
 * TradingView keeps such plots on their own scale for the same
 * reason. The plot still draws at its true price position; only its
 * claim on the axis is removed.
 */

export type DeclaredScale = "left" | "right" | "none"

export interface SeriesScaleAssignment {
  /** The Lightweight Charts price scale id the series attaches to. */
  readonly priceScaleId: string
  /** Whether the assignment follows the pane's price-scale side when
   * the user moves it (price-scale series) or names a fixed scale of
   * its own (a panel study's own scale). */
  readonly followsPaneSide: boolean
  /** Whether the series' last value shows as a chip on its scale. A
   * chip is the scale's own label; a foreign-magnitude series never
   * earns one on the price scale. */
  readonly lastValueVisible: boolean
  /** Whether the series stays out of its scale's autoscale range. */
  readonly excludeFromAutoscale: boolean
}

interface ValueInterval {
  readonly min: number
  readonly max: number
}

/** Bars of history a magnitude judgement is allowed to look at: the
 * recent past decides what a plot is, not a level it touched once
 * months ago. */
const INTERVAL_WINDOW_BARS = 120

function seriesInterval(view: PineSeriesView): ValueInterval | undefined {
  let min = Number.POSITIVE_INFINITY
  let max = Number.NEGATIVE_INFINITY
  const from = Math.max(0, view.data.length - INTERVAL_WINDOW_BARS)
  for (let index = from; index < view.data.length; index += 1) {
    const point = view.data[index]
    if (!point) {
      continue
    }
    if ("value" in point) {
      if (Number.isFinite(point.value)) {
        min = Math.min(min, point.value)
        max = Math.max(max, point.value)
      }
    } else if ("open" in point) {
      if (Number.isFinite(point.low) && Number.isFinite(point.high)) {
        min = Math.min(min, point.low)
        max = Math.max(max, point.high)
      }
    }
  }
  return min <= max ? { min, max } : undefined
}

function candleInterval(candles: readonly PineCandle[]): ValueInterval | undefined {
  let min = Number.POSITIVE_INFINITY
  let max = Number.NEGATIVE_INFINITY
  const from = Math.max(0, candles.length - INTERVAL_WINDOW_BARS)
  for (let index = from; index < candles.length; index += 1) {
    const candle = candles[index]
    if (!candle) {
      continue
    }
    min = Math.min(min, candle.low)
    max = Math.max(max, candle.high)
  }
  return min <= max ? { min, max } : undefined
}

/**
 * Two magnitudes belong together when their intervals overlap or sit
 * close beside each other: the gap may be at most half the wider
 * span, with a floor from the values' own size so that two flat
 * series near zero (an oscillator's zero line and its signal) still
 * read as one world. The half-span allowance is what lets a trailing
 * stop that currently sits a fair way under the price stay a price
 * plot, while a level a full price-range away does not.
 */
function intervalsCompatible(a: ValueInterval, b: ValueInterval): boolean {
  const gap = Math.max(b.min - a.max, a.min - b.max)
  if (gap <= 0) {
    return true
  }
  const span = Math.max(a.max - a.min, b.max - b.min)
  const magnitude = Math.max(Math.abs((a.min + a.max) / 2), Math.abs((b.min + b.max) / 2))
  return gap <= 0.5 * Math.max(span, 0.1 * magnitude)
}

function mergeIntervals(a: ValueInterval, b: ValueInterval): ValueInterval {
  return { min: Math.min(a.min, b.min), max: Math.max(a.max, b.max) }
}

interface Cluster {
  interval: ValueInterval
  readonly members: PineSeriesView[]
}

/**
 * Group plots whose magnitudes belong together. A plot joins every
 * cluster it is compatible with and merges them into one: a wide
 * series (an oscillator spanning 0-100) bridges its own flat level
 * lines (70 and 30 are separate plots) into a single cluster, which
 * is what keeps a study's plots on one scale the way the script
 * drew them.
 */
function clusterSeries(views: readonly PineSeriesView[]): Cluster[] {
  const clusters: Cluster[] = []
  for (const view of views) {
    const interval = seriesInterval(view)
    if (!interval) {
      continue
    }
    const compatible: number[] = []
    for (let index = 0; index < clusters.length; index += 1) {
      const cluster = clusters[index] as Cluster
      if (intervalsCompatible(cluster.interval, interval)) {
        compatible.push(index)
      }
    }
    const first = compatible[0]
    if (first === undefined) {
      clusters.push({ interval, members: [view] })
      continue
    }
    // The merged cluster keeps the first joined cluster's slot, so
    // cluster order stays first-appearance order.
    let mergedInterval = interval
    const members: PineSeriesView[] = [view]
    for (const index of compatible) {
      const cluster = clusters[index] as Cluster
      mergedInterval = mergeIntervals(mergedInterval, cluster.interval)
      members.push(...cluster.members)
    }
    clusters[first] = { interval: mergedInterval, members }
    for (const index of [...compatible.slice(1)].reverse()) {
      clusters.splice(index, 1)
    }
  }
  return clusters
}

/** Plots that carry values on a scale (markers and bands do not).
 * Histogram plots arrive as line views with a histogram style, so
 * the two value types cover them. */
function scaleBearing(view: PineSeriesView): boolean {
  return view.type === "line" || view.type === "candle"
}

/**
 * The scale a script declared for itself, read from its declaration
 * call (`indicator`/`study`/`strategy`): the engine's meta carries
 * `overlay` but no scale, and the declaration's argument list is the
 * one place the script states it. Only the declaration's own
 * arguments are scanned -- a `scale.` mention inside a plot call or a
 * comment is not a declaration.
 */
export function parseDeclaredScale(source: string): DeclaredScale | undefined {
  const declaration = /\b(?:indicator|study|strategy)\s*\(/.exec(source)
  if (!declaration) {
    return undefined
  }
  let index = declaration.index + declaration[0].length
  let depth = 1
  let argument = ""
  const args: string[] = []
  let quote: string | undefined
  while (index < source.length && depth > 0) {
    const char = source[index] as string
    const next = source[index + 1]
    if (quote !== undefined) {
      argument += char
      if (char === quote) {
        quote = undefined
      }
      index += 1
      continue
    }
    if (char === '"' || char === "'") {
      quote = char
      argument += char
      index += 1
      continue
    }
    if (char === "/" && next === "/") {
      while (index < source.length && source[index] !== "\n") {
        index += 1
      }
      continue
    }
    if (char === "(") {
      depth += 1
    } else if (char === ")") {
      depth -= 1
      if (depth === 0) {
        args.push(argument)
        break
      }
    } else if (char === "," && depth === 1) {
      args.push(argument)
      argument = ""
      index += 1
      continue
    }
    argument += char
    index += 1
  }
  for (const arg of args) {
    const match = /^\s*scale\s*=\s*scale\.(left|right|none)\s*$/.exec(arg)
    if (match) {
      return match[1] as DeclaredScale
    }
  }
  return undefined
}

const PRICE_ASSIGNMENT = (side: "left" | "right"): SeriesScaleAssignment => ({
  priceScaleId: side,
  followsPaneSide: true,
  lastValueVisible: true,
  excludeFromAutoscale: false,
})

const FOREIGN_ASSIGNMENT = (side: "left" | "right"): SeriesScaleAssignment => ({
  priceScaleId: side,
  followsPaneSide: true,
  lastValueVisible: false,
  excludeFromAutoscale: true,
})

/**
 * Assign one overlay study's main-pane plots. The cluster that lives
 * in the price's world shares the pane's price scale; every other
 * cluster keeps its true position on that scale but earns no chip
 * and no say in the autoscale range. A script that declared
 * `scale.none` asked for exactly that treatment for all of its
 * plots. A declared side names a real scale, which the price cluster
 * satisfies: the pane has one visible price scale and its side is
 * the pane setting's, not the script's, to choose.
 */
export function assignMainPaneScales(
  views: readonly PineSeriesView[],
  candles: readonly PineCandle[],
  options: { readonly declaredScale: DeclaredScale | undefined; readonly side: "left" | "right" },
): ReadonlyMap<string, SeriesScaleAssignment> {
  const assignments = new Map<string, SeriesScaleAssignment>()
  const bearing = views.filter(scaleBearing)
  if (options.declaredScale === "none") {
    for (const view of bearing) {
      assignments.set(view.id, FOREIGN_ASSIGNMENT(options.side))
    }
    return assignments
  }
  const reference = candleInterval(candles)
  const clusters = clusterSeries(bearing)
  const priceCluster =
    reference !== undefined
      ? clusters.find((cluster) => intervalsCompatible(cluster.interval, reference))
      : clusters[0]
  for (const cluster of clusters) {
    const assignment =
      cluster === priceCluster ? PRICE_ASSIGNMENT(options.side) : FOREIGN_ASSIGNMENT(options.side)
    for (const member of cluster.members) {
      assignments.set(member.id, assignment)
    }
  }
  // A plot with no values at all cannot be judged; it takes the
  // price treatment so a script that starts empty still lands where
  // its values will belong.
  for (const view of bearing) {
    if (!assignments.has(view.id)) {
      assignments.set(view.id, PRICE_ASSIGNMENT(options.side))
    }
  }
  return assignments
}

const SUB_OWNER_ASSIGNMENT: SeriesScaleAssignment = {
  priceScaleId: "right",
  followsPaneSide: false,
  lastValueVisible: true,
  excludeFromAutoscale: false,
}

const SUB_FOREIGN_ASSIGNMENT: SeriesScaleAssignment = {
  priceScaleId: "right",
  followsPaneSide: false,
  lastValueVisible: false,
  excludeFromAutoscale: true,
}

/**
 * Assign one panel study's sub-pane plots. The pane carries a
 * single scale -- there is no second axis beside it -- but the
 * scale must belong to one magnitude world: the study's dominant
 * cluster of plots. Every plot attaches to the pane's right scale,
 * yet only the dominant cluster earns the chip and the say in the
 * autoscale range. A foreign-magnitude plot (an EMA pair plotted
 * beside an RSI, a volume histogram beside a percentage) still
 * draws at its true values on that scale; it just may not stretch
 * the axis. When every plot claimed the range, one price-magnitude
 * plot stretched the pane's axis to the tens of thousands and the
 * oscillator's own values were left with no readable tick between
 * the axis ends -- the pane read as having no scale of its own,
 * which is the failure this assignment exists to prevent. The
 * dominant cluster is the one with the most scale-bearing plots
 * (an oscillator plus its level lines outvotes a stray pair of
 * price lines); ties keep first-appearance order, the order
 * clusterSeries already preserves. A single-cluster study is
 * unaffected: its one world owns the scale outright. This mirrors
 * the main pane's price/foreign distinction, with the pane's own
 * dominant cluster in the reference role the candles play there.
 */
export function assignSubPaneScales(
  views: readonly PineSeriesView[],
): ReadonlyMap<string, SeriesScaleAssignment> {
  const assignments = new Map<string, SeriesScaleAssignment>()
  const bearing = views.filter(scaleBearing)
  const clusters = clusterSeries(bearing)
  let owner: Cluster | undefined
  for (const cluster of clusters) {
    if (owner === undefined || cluster.members.length > owner.members.length) {
      owner = cluster
    }
  }
  for (const cluster of clusters) {
    const assignment = cluster === owner ? SUB_OWNER_ASSIGNMENT : SUB_FOREIGN_ASSIGNMENT
    for (const member of cluster.members) {
      assignments.set(member.id, assignment)
    }
  }
  // A plot with no values at all cannot be clustered; it takes the
  // owner treatment so a script that starts empty still lands where
  // its values will belong -- the main pane's rule for the same case.
  for (const view of bearing) {
    if (!assignments.has(view.id)) {
      assignments.set(view.id, SUB_OWNER_ASSIGNMENT)
    }
  }
  return assignments
}
