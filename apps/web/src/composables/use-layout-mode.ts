import { computed, onMounted, onUnmounted, ref, type ComputedRef, type Ref } from "vue"

export type LayoutMode = "phone" | "compact" | "desktop"

export interface LayoutModeState {
  readonly mode: Ref<LayoutMode>
  readonly isPhone: ComputedRef<boolean>
  readonly isCompact: ComputedRef<boolean>
  readonly isDesktop: ComputedRef<boolean>
}

const PHONE_QUERY = "(max-width: 768px)"
const COMPACT_QUERY = "(max-width: 1100px)"

export function layoutModeForWidth(width: number): LayoutMode {
  if (width <= 768) {
    return "phone"
  }
  if (width <= 1100) {
    return "compact"
  }
  return "desktop"
}

export function useLayoutMode(): LayoutModeState {
  const mode = ref<LayoutMode>(
    typeof window === "undefined" ? "desktop" : layoutModeForWidth(window.innerWidth),
  )
  let phoneQuery: MediaQueryList | undefined
  let compactQuery: MediaQueryList | undefined

  function update(): void {
    mode.value = layoutModeForWidth(window.innerWidth)
  }

  onMounted(() => {
    phoneQuery = window.matchMedia(PHONE_QUERY)
    compactQuery = window.matchMedia(COMPACT_QUERY)
    phoneQuery.addEventListener("change", update)
    compactQuery.addEventListener("change", update)
    window.addEventListener("resize", update)
    update()
  })

  onUnmounted(() => {
    phoneQuery?.removeEventListener("change", update)
    compactQuery?.removeEventListener("change", update)
    window.removeEventListener("resize", update)
  })

  return {
    mode,
    isPhone: computed(() => mode.value === "phone"),
    isCompact: computed(() => mode.value !== "desktop"),
    isDesktop: computed(() => mode.value === "desktop"),
  }
}
