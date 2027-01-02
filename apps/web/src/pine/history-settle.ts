import { watch } from 'vue'

/**
 * Wait until the instance's history load settles (Simon,
 * 2027-01-02): a run started while the chart instance was still
 * loading its history used to evaluate on whatever partial
 * series happened to be loaded — 1,999 bars instead of 20,980 —
 * with no warning. A start now waits for the load to land, so
 * the job is built from the full loaded history for the
 * configured window. Resolves immediately when nothing is
 * loading.
 */
export function waitForHistorySettled(isLoading: () => boolean): Promise<void> {
  if (!isLoading()) {
    return Promise.resolve()
  }
  return new Promise<void>((resolve) => {
    const stop = watch(isLoading, (loading) => {
      if (!loading) {
        stop()
        resolve()
      }
    })
  })
}
