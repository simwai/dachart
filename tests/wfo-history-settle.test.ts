import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { nextTick, ref } from 'vue'

import { describe, expect, it } from 'vitest'

import { waitForHistorySettled } from '../apps/web/src/pine/history-settle'

const read = (path: string): string => readFileSync(join(process.cwd(), path), 'utf8')
const PANEL = read('apps/web/src/components/wfo-panel.vue')
const TESTER = read('apps/web/src/components/strategy-tester.vue')

// Job 7 (Simon, 2027-01-02): the optimiser silently ran on
// partial history when a start beat the instance's history load
// (1,999 bars / 34 trades instead of 20,980 / 302). A start now
// waits for the load to settle before the job is built.
describe('waitForHistorySettled', () => {
  it('resolves at once when nothing is loading', async () => {
    await expect(waitForHistorySettled(() => false)).resolves.toBeUndefined()
  })

  it('stays pending while the load is in flight and resolves when it lands', async () => {
    const loading = ref(true)
    let resolved = false
    const pending = waitForHistorySettled(() => loading.value).then(() => {
      resolved = true
    })
    await nextTick()
    expect(resolved).toBe(false)
    loading.value = false
    await pending
    expect(resolved).toBe(true)
  })
})

describe('the start path is gated on the load', () => {
  it('startRun awaits the settle before the job record is built', () => {
    const start = PANEL.indexOf('async function startRun(): Promise<void> {')
    const gate = PANEL.indexOf('await waitForHistorySettled(', start)
    const job = PANEL.indexOf('const job: WfoJobRecord = {', start)
    expect(start).toBeGreaterThanOrEqual(0)
    expect(gate).toBeGreaterThan(start)
    expect(job).toBeGreaterThan(gate)
  })

  it('the tester hands its load state down to the panel', () => {
    expect(PANEL).toContain('historyLoading?: boolean | undefined')
    expect(TESTER).toContain(':history-loading="props.loading ?? false"')
    expect(PANEL).toContain("t('tester.wfo.historyLoadingNote')")
  })
})
