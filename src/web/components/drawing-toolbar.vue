<script setup lang="ts">
import {
  PhArrowClockwise,
  PhArrowCounterClockwise,
  PhArrowUpRight,
  PhBroom,
  PhCursor,
  PhEraser,
  PhLineSegment,
  PhMagnet,
  PhPencilSimple,
  PhPercent,
  PhTrash,
  PhTrendDown,
  PhTrendUp,
} from "@phosphor-icons/vue"
import { computed, onUnmounted, ref, watch } from "vue"

import { useDrawingStore } from "../stores/drawing-store"
import AppButton from "./app-button.vue"

interface Props {
  paneIndex: number
}

const props = defineProps<Props>()

const drawing = useDrawingStore()

const _selectedInPane = computed(() => {
  const selected = drawing.drawings.find((entry) => entry.id === drawing.selectedId)
  return selected !== undefined && selected.paneIndex === props.paneIndex
})

const _paneDrawingCount = computed(() => drawing.drawingsForPane(props.paneIndex).length)

// Remove-all is destructive enough to need a second tap, but a modal
// would break the drawing flow; the button itself arms for a few
// seconds instead, mirroring the Results view's delete confirm.
const CONFIRM_REMOVE_ALL_MS = 3000
const _confirmRemoveAll = ref(false)
let _confirmTimer: ReturnType<typeof setTimeout> | undefined

function _disarmRemoveAll(): void {
  _confirmRemoveAll.value = false
  if (_confirmTimer) {
    clearTimeout(_confirmTimer)
    _confirmTimer = undefined
  }
}

function onRemoveAllClick(): void {
  if (!_confirmRemoveAll.value) {
    _confirmRemoveAll.value = true
    _confirmTimer = setTimeout(_disarmRemoveAll, CONFIRM_REMOVE_ALL_MS)
    return
  }
  _disarmRemoveAll()
  drawing.removeAllInPane(props.paneIndex)
}

watch(
  () => [drawing.tool, drawing.selectedId],
  () => {
    _disarmRemoveAll()
  },
)

onUnmounted(_disarmRemoveAll)
</script>

<template>
  <div
    class="flex flex-col gap-1 max-[768px]:flex-row max-[768px]:flex-nowrap"
    role="toolbar"
    aria-label="Drawing tools"
    data-testid="drawing-toolbar"
  >
    <AppButton
      :icon="PhArrowCounterClockwise"
      tooltip="Undo (Ctrl+Z)"
      :disabled="!drawing.canUndo"
      variant="ghost"
      testid="drawing-undo"
      @click="drawing.undo()"
    />
    <AppButton
      :icon="PhArrowClockwise"
      tooltip="Redo (Ctrl+Shift+Z)"
      :disabled="!drawing.canRedo"
      variant="ghost"
      testid="drawing-redo"
      @click="drawing.redo()"
    />
    <AppButton
      :icon="PhCursor"
      tooltip="Cursor (select and drag drawings)"
      :active="drawing.tool === 'cursor'"
      variant="ghost"
      testid="draw-tool-cursor"
      @click="drawing.setTool('cursor')"
    />
    <AppButton
      :icon="PhLineSegment"
      tooltip="Trendline"
      :active="drawing.tool === 'trendline'"
      variant="ghost"
      testid="draw-tool-trendline"
      @click="drawing.setTool('trendline')"
    />
    <AppButton
      :icon="PhArrowUpRight"
      tooltip="Ray"
      :active="drawing.tool === 'ray'"
      variant="ghost"
      testid="draw-tool-ray"
      @click="drawing.setTool('ray')"
    />
    <AppButton
      :icon="PhPercent"
      tooltip="Fib retracement"
      :active="drawing.tool === 'fib'"
      variant="ghost"
      testid="draw-tool-fib"
      @click="drawing.setTool('fib')"
    />
    <AppButton
      :icon="PhTrendUp"
      tooltip="Long position"
      :active="drawing.tool === 'position-long'"
      variant="ghost"
      testid="draw-tool-position-long"
      @click="drawing.setTool('position-long')"
    />
    <AppButton
      :icon="PhTrendDown"
      tooltip="Short position"
      :active="drawing.tool === 'position-short'"
      variant="ghost"
      testid="draw-tool-position-short"
      @click="drawing.setTool('position-short')"
    />
    <AppButton
      :icon="PhPencilSimple"
      tooltip="Brush (freehand stroke)"
      :active="drawing.tool === 'brush'"
      variant="ghost"
      testid="draw-tool-brush"
      @click="drawing.setTool('brush')"
    />
    <AppButton
      :icon="PhEraser"
      tooltip="Eraser (wipe across drawings to delete them)"
      :active="drawing.tool === 'eraser'"
      variant="ghost"
      testid="draw-tool-eraser"
      @click="drawing.setTool('eraser')"
    />
    <AppButton
      :icon="PhMagnet"
      tooltip="Magnet (snap anchors to candle OHLC)"
      :active="drawing.magnet"
      variant="ghost"
      testid="draw-tool-magnet"
      @click="drawing.toggleMagnet()"
    />
    <AppButton
      :icon="PhTrash"
      tooltip="Delete selected drawing"
      :disabled="!_selectedInPane"
      variant="ghost"
      testid="draw-delete-selected"
      @click="drawing.removeSelected()"
    />
    <AppButton
      :icon="PhBroom"
      :label="_confirmRemoveAll ? 'Confirm' : undefined"
      :tooltip="_confirmRemoveAll ? 'Tap again to remove all drawings' : 'Remove all drawings'"
      :disabled="_paneDrawingCount === 0"
      :variant="_confirmRemoveAll ? 'danger' : 'ghost'"
      testid="draw-delete-all"
      @click="onRemoveAllClick()"
    />
  </div>
</template>
