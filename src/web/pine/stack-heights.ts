/**
 * Height bookkeeping for one chart pane's stack: the main chart plus
 * its indicator sub-panes, keyed the way the stack itself is keyed
 * ("main" plus one entry per panel-study instance id).
 *
 * Heights are stored in px because a resize gesture is a px transfer
 * between two neighbouring panes, so the persisted layout holds
 * exactly what the user last arranged. The stored px are not a
 * contract every screen must reproduce literally: each device fits
 * them into its own stack total at render time
 * (fitStackHeightsToTotal), which keeps a layout dragged on a phone
 * proportional when it opens on a desktop.
 */

export const MAIN_PANE_KEY = "main"
export const MAIN_PANE_MIN_HEIGHT = 120
export const SUB_PANE_MIN_HEIGHT = 48

export interface StackHeightDefaults {
  readonly main: number
  readonly sub: number
}

export function stackMinHeight(key: string): number {
  return key === MAIN_PANE_KEY ? MAIN_PANE_MIN_HEIGHT : SUB_PANE_MIN_HEIGHT
}

export function stackDefaultHeight(key: string, defaults: StackHeightDefaults): number {
  return key === MAIN_PANE_KEY ? defaults.main : defaults.sub
}

/** Stored px where the key has them, the default height where it does not. */
export function fillStackHeights(
  stored: Readonly<Record<string, number>> | undefined,
  keys: readonly string[],
  defaults: StackHeightDefaults,
): Record<string, number> {
  const filled: Record<string, number> = {}
  for (const key of keys) {
    filled[key] = stored?.[key] ?? stackDefaultHeight(key, defaults)
  }
  return filled
}

/**
 * Raise every pane to its minimum and leave the total free to settle
 * where it settles -- the desktop reading, where the pane column is
 * content-sized and no external budget constrains the stack.
 */
export function clampStackHeights(
  px: Readonly<Record<string, number>>,
  keys: readonly string[],
): Record<string, number> {
  const clamped: Record<string, number> = {}
  for (const key of keys) {
    clamped[key] = Math.max(stackMinHeight(key), px[key] ?? stackMinHeight(key))
  }
  return clamped
}

/**
 * Fit the stack into a hard total (the phone column is exactly the
 * viewport, so the stack may never outgrow it). Sub-panes hold their
 * px and the main chart takes the remainder, mirroring how the phone
 * layout flexes the main chart around fixed-height panels; only when
 * the sub-panes together would squeeze the main chart below its
 * minimum do they shrink, proportionally toward their own minimums,
 * so the panes the user made large stay relatively large.
 *
 * One exception: a stack of exactly the main chart plus ONE
 * sub-pane guarantees the main chart at least half the total. A
 * lone oscillator pane is a guest of the price pane, and a stored
 * split that hands it more than half (Simon's layout carried main
 * 130 / RSI 237 from another context) renders as a broken chart,
 * not as a preference -- while a multi-pane stack's splits are the
 * user's own arrangement and keep the general rule, drags included.
 */
export function fitStackHeightsToTotal(
  px: Readonly<Record<string, number>>,
  keys: readonly string[],
  total: number,
): Record<string, number> {
  const subs = keys.filter((key) => key !== MAIN_PANE_KEY)
  const raised = subs.map((key) => ({
    key,
    min: stackMinHeight(key),
    value: Math.max(stackMinHeight(key), px[key] ?? stackMinHeight(key)),
  }))
  let subTotal = raised.reduce((sum, entry) => sum + entry.value, 0)
  const mainShare =
    keys.includes(MAIN_PANE_KEY) && subs.length === 1
      ? Math.max(MAIN_PANE_MIN_HEIGHT, Math.ceil(total / 2))
      : MAIN_PANE_MIN_HEIGHT
  const availableSubs = total - mainShare
  if (subTotal > availableSubs) {
    const minTotal = raised.reduce((sum, entry) => sum + entry.min, 0)
    const excess = subTotal - minTotal
    const targetExcess = availableSubs - minTotal
    if (targetExcess <= 0 || excess <= 0) {
      // The budget cannot hold even the minimums: every sub-pane sits
      // at its minimum and the main chart takes what is left, however
      // small -- the column clips rather than scrolls, by design.
      for (const entry of raised) {
        entry.value = entry.min
      }
      subTotal = minTotal
    } else {
      const factor = targetExcess / excess
      subTotal = 0
      for (const entry of raised) {
        entry.value = entry.min + (entry.value - entry.min) * factor
        subTotal += entry.value
      }
    }
  }
  const fitted: Record<string, number> = {}
  for (const entry of raised) {
    fitted[entry.key] = entry.value
  }
  if (keys.includes(MAIN_PANE_KEY)) {
    fitted[MAIN_PANE_KEY] = total - subTotal
  }
  return fitted
}

/**
 * Move a boundary by `delta` px (positive grows the upper pane). The
 * pair's total never changes: one pane's gain is the other's loss,
 * and the transfer clamps at both minimums so neither side can be
 * dragged shut. The room is measured from each pane's actual size,
 * not from its minimum: a pane the phone fit left below its minimum
 * (a budget too small for every minimum) must still follow the
 * finger smoothly back into the valid range -- measuring from the
 * minimum instead would snap it there on the first move, in either
 * drag direction, and deadlock the pair when the neighbour sits at
 * its own minimum.
 */
export function transferStackHeight(
  px: Readonly<Record<string, number>>,
  upperKey: string,
  lowerKey: string,
  delta: number,
): Record<string, number> {
  const upper = px[upperKey]
  const lower = px[lowerKey]
  if (upper === undefined || lower === undefined) {
    return { ...px }
  }
  const applied = Math.min(
    Math.max(delta, -Math.max(0, upper - stackMinHeight(upperKey))),
    Math.max(0, lower - stackMinHeight(lowerKey)),
  )
  if (applied === 0) {
    return { ...px }
  }
  return { ...px, [upperKey]: upper + applied, [lowerKey]: lower - applied }
}

/**
 * Reset one boundary's split to the default proportion: the pair
 * keeps its combined px, divided the way the two panes' default
 * heights divide, clamped so neither side lands below its minimum.
 */
export function resetStackSplit(
  px: Readonly<Record<string, number>>,
  upperKey: string,
  lowerKey: string,
  defaults: StackHeightDefaults,
): Record<string, number> {
  const upper = px[upperKey]
  const lower = px[lowerKey]
  if (upper === undefined || lower === undefined) {
    return { ...px }
  }
  const pairTotal = upper + lower
  const defaultUpper = stackDefaultHeight(upperKey, defaults)
  const defaultLower = stackDefaultHeight(lowerKey, defaults)
  const proportional = (pairTotal * defaultUpper) / (defaultUpper + defaultLower)
  const nextUpper = Math.min(
    Math.max(proportional, stackMinHeight(upperKey)),
    pairTotal - stackMinHeight(lowerKey),
  )
  return { ...px, [upperKey]: nextUpper, [lowerKey]: pairTotal - nextUpper }
}

/**
 * Re-derive the stored heights after the stack's membership changed.
 * Surviving panes keep their px untouched; a departed pane's px go to
 * the main chart and a new pane is funded out of the main chart, so
 * the stack total survives add/remove and no pane the user sized is
 * silently rescaled. A new pane gets its default height while the
 * main chart can fund it without crossing its own minimum; below
 * that, new panes share what is above the main minimum (each first
 * guaranteed its own minimum, the rest in proportion to its default's
 * excess over that minimum), and on a stack too small for even that
 * they still get their minimum and the main chart takes the rest.
 */
export function rebalanceStackMembership(
  previous: Readonly<Record<string, number>>,
  keys: readonly string[],
  defaults: StackHeightDefaults,
): Record<string, number> {
  const next: Record<string, number> = {}
  for (const key of keys) {
    if (key === MAIN_PANE_KEY) {
      continue
    }
    const kept = previous[key]
    if (kept !== undefined) {
      next[key] = kept
    }
  }
  let freed = 0
  for (const [key, value] of Object.entries(previous)) {
    if (key !== MAIN_PANE_KEY && !keys.includes(key)) {
      freed += value
    }
  }
  const added = keys.filter((key) => key !== MAIN_PANE_KEY && previous[key] === undefined)
  let main = (previous[MAIN_PANE_KEY] ?? defaults.main) + freed
  if (added.length > 0) {
    const need = added.reduce((sum, key) => sum + stackDefaultHeight(key, defaults), 0)
    const fundable = main - MAIN_PANE_MIN_HEIGHT
    if (fundable >= need) {
      for (const key of added) {
        next[key] = stackDefaultHeight(key, defaults)
      }
      main -= need
    } else {
      const minTotal = added.length * SUB_PANE_MIN_HEIGHT
      const extra = Math.max(0, fundable - minTotal)
      const excessTotal = added.reduce(
        (sum, key) => sum + (stackDefaultHeight(key, defaults) - SUB_PANE_MIN_HEIGHT),
        0,
      )
      let spent = 0
      for (const key of added) {
        const excess = stackDefaultHeight(key, defaults) - SUB_PANE_MIN_HEIGHT
        const share = excessTotal > 0 ? (extra * excess) / excessTotal : 0
        const allocation = SUB_PANE_MIN_HEIGHT + share
        next[key] = allocation
        spent += allocation
      }
      main -= spent
    }
  }
  if (keys.includes(MAIN_PANE_KEY)) {
    next[MAIN_PANE_KEY] = main
  }
  return next
}
