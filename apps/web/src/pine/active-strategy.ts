import { from } from 'super-result'

import { z } from 'zod'

import { type GraphicsItem } from './script-graphics.js'

// One strategy is active at a time (Simon, 2026-12-31): the pick in
// the Strategy Tester's heading menu IS the activation, and every
// label-class output on the chart answers to it — a strategy that is
// applied but not the active one draws its plots and nothing else:
// no trade markers, no script labels, no legend row, no last-value
// tags on the price axis. Until then every applied strategy drew
// all of it, so three instances of one strategy tripled every label
// on the pane. The pick lives in the active-strategy store; this
// module holds its storage shape and the pure suppression rules the
// chart rendering reads, so the tester, the panes and the add flows
// cannot drift into separate notions of "active".

export function activeStrategyStorageKey(layoutId: string): string {
  return `dachart.activeStrategy.${layoutId}`
}

const activeStrategyPickSchema = z.object({
  strategyKey: z.string().min(1),
})

export function parseActiveStrategyPick(raw: string | null): string | undefined {
  if (raw === null) {
    return undefined
  }
  const parsed = from((): unknown => JSON.parse(raw))
  if (!parsed.ok) {
    return undefined
  }
  const result = activeStrategyPickSchema.safeParse(parsed.value)
  return result.success ? result.data.strategyKey : undefined
}

export function serializeActiveStrategyPick(strategyKey: string): string {
  return JSON.stringify({ strategyKey })
}

/** The tester entry key of one applied instance: pane and instance. */
export function strategyEntryKey(paneIndex: number, instanceId: string): string {
  return `${paneIndex}:${instanceId}`
}

/**
 * True when this instance's labels stay off the chart: it is a
 * strategy, an active strategy exists, and it is not this one.
 * Indicators are never suppressed (the rule is about strategies),
 * and with no resolved active key nothing is suppressed — a context
 * that never resolved a pick (a bare pane render) keeps the old
 * behaviour instead of blanking every strategy's labels.
 */
export function strategyLabelsSuppressed(
  entryKey: string,
  kind: string | undefined,
  activeKey: string | undefined,
): boolean {
  return kind === 'strategy' && activeKey !== undefined && entryKey !== activeKey
}

/**
 * A suppressed strategy's graphics keep their geometry (lines,
 * boxes, fills, bands) and lose only their text: the label items
 * and the plotshape marker labels.
 */
export function withoutStrategyLabels(items: readonly GraphicsItem[]): readonly GraphicsItem[] {
  return items.filter((item) => item.kind !== 'label' && item.kind !== 'markerLabel')
}
