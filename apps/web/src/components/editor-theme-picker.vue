<script setup lang="ts">
import { PhPalette } from '@phosphor-icons/vue'
import { ref } from 'vue'

import { anchoredPanelShiftPx } from '../pine/anchored-panel'
import { EDITOR_THEMES } from '../pine/editor-themes'
import { useSettingsStore } from '../stores/settings-store'
import AppButton from './app-button.vue'

const settings = useSettingsStore()

const _open = ref(false)
const _anchor = ref<HTMLElement | undefined>(undefined)
const _panelShiftPx = ref(0)

// The theme panel's width is its w-52 class (13rem); the viewport
// clamp below needs the number the class produces, so the two are
// stated side by side -- here and in the panel's class list.
const THEME_PANEL_WIDTH_PX = 208
const THEME_PANEL_MARGIN_PX = 8

// The panel hangs off the button's right edge; on a phone the
// footer's wrapped row puts that button at the left edge, where the
// anchored panel would start off-screen, so opening measures the
// button and shifts the panel back inside the viewport.
function onToggle(): void {
  if (!_open.value) {
    const anchor = _anchor.value
    if (anchor) {
      _panelShiftPx.value = anchoredPanelShiftPx({
        anchorEdgePx: anchor.getBoundingClientRect().right,
        panelWidthPx: THEME_PANEL_WIDTH_PX,
        viewportWidthPx: window.innerWidth,
        marginPx: THEME_PANEL_MARGIN_PX,
      })
    }
  }
  _open.value = !_open.value
}

function pick(id: string): void {
  settings.setEditorTheme(id)
  _open.value = false
}
</script>

<template>
  <div ref="_anchor" class="relative">
    <AppButton
      :icon="PhPalette"
      :label="settings.editorTheme.label"
      variant="ghost"
      testid="theme-picker-button"
      @click="onToggle"
    />
    <div
      v-if="_open"
      class="absolute right-0 bottom-full z-10 mb-1 w-52 rounded-md border border-border bg-surface p-1 shadow-lg"
      :style="{ transform: `translateX(${_panelShiftPx}px)` }"
      data-testid="theme-picker"
    >
      <button
        v-for="theme in EDITOR_THEMES"
        :key="theme.id"
        type="button"
        class="flex min-h-9 w-full items-center gap-2 rounded px-1.5 py-1.5 text-left text-body hover:bg-surface-muted max-[1100px]:min-h-11"
        :class="theme.id === settings.editorTheme.id ? 'text-accent' : 'text-fg'"
        :data-testid="`theme-option-${theme.id}`"
        @click="pick(theme.id)"
      >
        <span class="flex gap-0.5" aria-hidden="true">
          <span
            class="h-3 w-3 rounded-full border border-border"
            :style="{ background: theme.tokens.keyword.color }"
          />
          <span
            class="h-3 w-3 rounded-full border border-border"
            :style="{ background: theme.tokens.string.color }"
          />
          <span
            class="h-3 w-3 rounded-full border border-border"
            :style="{ background: theme.tokens.number.color }"
          />
        </span>
        {{ theme.label }}
      </button>
    </div>
  </div>
</template>
