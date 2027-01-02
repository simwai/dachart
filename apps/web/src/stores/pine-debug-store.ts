import { defineStore } from 'pinia'
import { from } from 'super-result'
import { computed, ref } from 'vue'
import { z } from 'zod'

import { type PineCandle } from '@dachart/shared/pine-candle.interface.js'
import { type PineDebugHaltView } from '@dachart/shared/pine-debug-halt-view.interface.js'
import { type PineDebugResult } from '@dachart/shared/pine-debug-result.interface.js'

export type PineDebugStatus = 'idle' | 'running' | 'halted' | 'done' | 'failed'

const BREAKPOINTS_STORAGE_KEY = 'dachart.debug.breakpoints.v1'

// A corrupt entry degrades to an empty list for that key instead of
// discarding every script's breakpoints with it.
const breakpointMapSchema = z.record(z.string(), z.array(z.number()).catch([]))

export function parseBreakpointMap(raw: string | null): Record<string, number[]> {
  if (!raw) {
    return {}
  }
  const parsed = from((): unknown => JSON.parse(raw))
  if (!parsed.ok) {
    return {}
  }
  const result = breakpointMapSchema.safeParse(parsed.value)
  return result.success ? result.data : {}
}

function loadBreakpointMap(): Record<string, number[]> {
  const stored = from(() => localStorage.getItem(BREAKPOINTS_STORAGE_KEY))
  return parseBreakpointMap(stored.ok ? stored.value : null)
}

/**
 * The debugger slice of the Pine workspace: breakpoint lines per
 * script and the run-to-point session state. Breakpoints are keyed
 * by the pine store's script key (`id:<script id>` or
 * `draft:<name>`); the pine store passes its current key at call
 * time, so this store never reaches into the editor's state.
 */
export const usePineDebugStore = defineStore('pine-debug', () => {
  /** Breakpoint lines (1-based) of the current script, sorted ascending. */
  const _breakpoints = ref<readonly number[]>([])
  const _debugStatus = ref<PineDebugStatus>('idle')
  const _debugResult = ref<PineDebugResult | undefined>(undefined)
  const _debugPane = ref(-1)
  const _debugCandles = ref<readonly PineCandle[]>([])

  const breakpoints = computed(() => _breakpoints.value)
  const debugStatus = computed(() => _debugStatus.value)
  const debugResult = computed(() => _debugResult.value)
  const debugHalt = computed<PineDebugHaltView | undefined>(
    () => _debugResult.value?.halt ?? undefined,
  )
  const debugPane = computed(() => _debugPane.value)
  const debugCandles = computed(() => _debugCandles.value)

  function loadBreakpointsFor(key: string): void {
    const map = loadBreakpointMap()
    _breakpoints.value = [...(map[key] ?? [])].sort((a, b) => a - b)
  }

  function _persistBreakpoints(key: string): void {
    const map = loadBreakpointMap()
    map[key] = [..._breakpoints.value]
    // Storage full/blocked: breakpoints stay in memory for the session.
    void from(() => {
      localStorage.setItem(BREAKPOINTS_STORAGE_KEY, JSON.stringify(map))
    })
  }

  function toggleBreakpoint(line: number, key: string): void {
    const next = new Set(_breakpoints.value)
    if (next.has(line)) {
      next.delete(line)
    } else {
      next.add(line)
    }
    _breakpoints.value = [...next].sort((a, b) => a - b)
    _persistBreakpoints(key)
  }

  function beginDebug(paneIndex: number, candles: readonly PineCandle[]): void {
    _debugStatus.value = 'running'
    _debugPane.value = paneIndex
    _debugCandles.value = candles
  }

  function completeDebug(result: PineDebugResult): void {
    _debugResult.value = result
    _debugStatus.value = result.halt ? 'halted' : 'done'
  }

  function failDebug(): void {
    _debugStatus.value = 'failed'
  }

  function stopDebug(): void {
    _debugStatus.value = 'idle'
    _debugResult.value = undefined
    _debugPane.value = -1
    _debugCandles.value = []
  }

  return {
    breakpoints,
    debugStatus,
    debugResult,
    debugHalt,
    debugPane,
    debugCandles,
    loadBreakpointsFor,
    toggleBreakpoint,
    beginDebug,
    completeDebug,
    failDebug,
    stopDebug,
  }
})
