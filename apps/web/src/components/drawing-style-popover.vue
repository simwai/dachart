<script setup lang="ts">
import { PhEye, PhEyeSlash, PhLock, PhLockOpen, PhTrash, PhX } from "@phosphor-icons/vue"
import { computed } from "vue"
import { useI18n } from "vue-i18n"

import type { Drawing, DrawingLineStyle } from "@dachart/shared/drawing.js"
import { useDrawingStore } from "../stores/drawing-store"
import AppButton from "./app-button.vue"

interface Props {
  paneIndex: number
}

const props = defineProps<Props>()

const { t } = useI18n()

const drawing = useDrawingStore()

// The popover edits the pane's selected drawing only; it stays
// mounted while the drawing is hidden so hide is never a dead end
// (there is no object tree yet to recover a hidden drawing from).
const _selected = computed(() => {
  const found = drawing.drawings.find((entry) => entry.id === drawing.selectedId)
  return found !== undefined && found.paneIndex === props.paneIndex ? found : undefined
})

const PALETTE = [
  "#9a8ac6",
  "#e8e6f0",
  "#f85149",
  "#3fb950",
  "#d29922",
  "#58a6ff",
  "#f778ba",
] as const
const WIDTHS = [1, 2, 3, 4] as const
const LINE_STYLES: readonly DrawingLineStyle[] = ["solid", "dashed", "dotted"]

const _isText = computed(() => _selected.value?.kind === "text")
const _locked = computed(() => _selected.value?.locked === true)

function _patch(patch: Partial<Drawing>): void {
  const current = _selected.value
  if (!current) {
    return
  }
  drawing.updateDrawing({ ...current, ...patch })
}

function _onTextChange(event: Event): void {
  const value = (event.target as HTMLInputElement).value
  _patch({ text: value === "" ? " " : value })
}

function _onCustomColor(event: Event): void {
  _patch({ color: (event.target as HTMLInputElement).value })
}
</script>

<template>
  <div
    v-if="_selected"
    class="pointer-events-auto absolute top-2 left-1/2 z-20 flex max-w-[calc(100%-1rem)] -translate-x-1/2 flex-wrap items-center gap-1 rounded-md border border-border bg-surface px-1.5 py-1 shadow-lg"
    data-testid="drawing-style-popover"
  >
    <span
      v-for="swatch in PALETTE"
      :key="swatch"
      class="h-5 w-5 shrink-0 cursor-pointer rounded-full border"
      :class="_selected.color === swatch ? 'border-fg' : 'border-border'"
      :style="{ backgroundColor: swatch }"
      :title="swatch"
      @click="_patch({ color: swatch })"
    />
    <input
      type="color"
      class="h-5 w-7 shrink-0 cursor-pointer rounded border border-border bg-transparent"
      :value="_selected.color"
      :aria-label="t('tools.drawing.style.customColor')"
      @input="_onCustomColor"
    />
    <template v-if="!_isText">
      <span class="mx-0.5 h-5 w-px bg-border" />
      <button
        v-for="width in WIDTHS"
        :key="width"
        type="button"
        class="flex h-6 w-6 shrink-0 items-center justify-center rounded"
        :class="(_selected.lineWidth ?? 1) === width ? 'bg-surface-muted' : ''"
        :disabled="_locked"
        :title="`${width}px`"
        :data-testid="`drawing-width-${width}`"
        @click="_patch({ lineWidth: width })"
      >
        <span class="block w-3.5 bg-fg" :style="{ height: `${width}px` }" />
      </button>
      <span class="mx-0.5 h-5 w-px bg-border" />
      <button
        v-for="style in LINE_STYLES"
        :key="style"
        type="button"
        class="flex h-6 w-7 shrink-0 items-center justify-center rounded"
        :class="(_selected.lineStyle ?? 'solid') === style ? 'bg-surface-muted' : ''"
        :disabled="_locked"
        :title="t(`tools.drawing.style.${style}`)"
        :data-testid="`drawing-style-${style}`"
        @click="_patch({ lineStyle: style })"
      >
        <span
          class="block w-4 border-t-2 border-fg"
          :class="
            style === 'dashed'
              ? 'border-dashed'
              : style === 'dotted'
                ? 'border-dotted'
                : 'border-solid'
          "
        />
      </button>
    </template>
    <input
      v-if="_isText"
      type="text"
      class="ml-1 h-7 w-36 rounded border border-border bg-surface-muted px-2 text-body text-fg"
      :value="_selected.text ?? ''"
      :disabled="_locked"
      :aria-label="t('tools.drawing.style.textContent')"
      data-testid="drawing-text-input"
      @change="_onTextChange"
    />
    <span class="mx-0.5 h-5 w-px bg-border" />
    <AppButton
      :icon="_locked ? PhLock : PhLockOpen"
      :tooltip="t(_locked ? 'tools.drawing.style.unlock' : 'tools.drawing.style.lock')"
      :active="_locked"
      variant="ghost"
      testid="drawing-lock-toggle"
      @click="_patch({ locked: !_locked })"
    />
    <AppButton
      :icon="_selected.hidden ? PhEyeSlash : PhEye"
      :tooltip="t(_selected.hidden ? 'tools.drawing.style.show' : 'tools.drawing.style.hide')"
      :active="_selected.hidden === true"
      variant="ghost"
      testid="drawing-hide-toggle"
      @click="_patch({ hidden: _selected.hidden !== true })"
    />
    <AppButton
      :icon="PhTrash"
      :tooltip="t('tools.drawing.deleteSelected')"
      :disabled="_locked"
      variant="ghost"
      testid="drawing-popover-delete"
      @click="drawing.removeSelected()"
    />
    <AppButton
      :icon="PhX"
      :tooltip="t('tools.drawing.style.close')"
      variant="ghost"
      testid="drawing-popover-close"
      @click="drawing.select(undefined)"
    />
  </div>
</template>
