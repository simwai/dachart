import { defineStore } from 'pinia'
import { ref } from 'vue'

/**
 * Click-to-place for `input.time(..., confirm = true)`: the inputs
 * panel arms a placement with the input's id and a callback, and the
 * next click on any chart resolves it with that bar's open time
 * (epoch ms, Pine's time unit). One placement at a time — arming a
 * second input replaces the first, and a click anywhere on the
 * chart both resolves and disarms, so a stale arm can never fire
 * into a later, unrelated click.
 */
export const useTimePlacementStore = defineStore('time-placement', () => {
  const armedInputId = ref<string | undefined>(undefined)
  const _resolve = ref<((timeMs: number) => void) | undefined>(undefined)

  function arm(inputId: string, resolve: (timeMs: number) => void): void {
    armedInputId.value = inputId
    _resolve.value = resolve
  }

  function cancel(): void {
    armedInputId.value = undefined
    _resolve.value = undefined
  }

  /** Returns true when a placement was armed and consumed the click. */
  function resolveWith(timeMs: number): boolean {
    const resolve = _resolve.value
    if (!resolve) {
      return false
    }
    cancel()
    resolve(timeMs)
    return true
  }

  return { armedInputId, arm, cancel, resolveWith }
})
