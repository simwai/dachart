import { from } from "super-result"
import { onMounted, onUnmounted, ref, type Ref } from "vue"

export interface FullscreenToggle {
  readonly isFullscreen: Ref<boolean>
  toggle: () => Promise<void>
}

// The browser owns the fullscreen state: it can change without our
// button (Esc, the browser's own UI), so whether we are fullscreen is
// always derived from document.fullscreenElement, never remembered
// from the click. This pure check is the whole derivation.
export function fullscreenBelongsTo(
  fullscreenElement: Element | null,
  target: Element | undefined,
): boolean {
  return target !== undefined && fullscreenElement === target
}

export function useFullscreen(target: Ref<HTMLElement | undefined>): FullscreenToggle {
  const isFullscreen = ref(false)

  function sync(): void {
    isFullscreen.value = fullscreenBelongsTo(document.fullscreenElement, target.value)
  }

  // requestFullscreen rejects when the browser refuses (no user
  // gesture, an embedding page without the permission). That refusal
  // is the browser's answer, not an app error: it is swallowed and
  // the visible state simply stays whatever fullscreenchange reports.
  async function toggle(): Promise<void> {
    const element = target.value
    if (document.fullscreenElement !== null) {
      await from(document.exitFullscreen())
    } else if (element !== undefined) {
      await from(element.requestFullscreen())
    }
    sync()
  }

  onMounted(() => {
    document.addEventListener("fullscreenchange", sync)
    sync()
  })

  onUnmounted(() => {
    document.removeEventListener("fullscreenchange", sync)
  })

  return { isFullscreen, toggle }
}
