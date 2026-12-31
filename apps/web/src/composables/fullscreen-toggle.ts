import { type Ref } from "vue"

export interface FullscreenToggle {
  readonly isFullscreen: Ref<boolean>
  toggle: () => Promise<void>
}
