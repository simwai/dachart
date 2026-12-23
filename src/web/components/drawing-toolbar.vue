<script setup lang="ts">
// The drawing toolbar of one pane: pointer tool selection, the magnet
// toggle and delete-selected. It acts on the shared drawing store; the
// delete button is scoped to this pane -- it is only enabled when the
// selected drawing belongs to this pane. Every button is an AppButton
// (icon required); the active tool and the magnet state ride AppButton's
// active prop, which is also the non-colour state indicator.

import {
  PhArrowUpRight,
  PhCursor,
  PhLineSegment,
  PhMagnet,
  PhPercent,
  PhTrash,
} from "@phosphor-icons/vue";
import { computed } from "vue";

import { useDrawingStore } from "../stores/drawing-store";
import AppButton from "./app-button.vue";

interface Props {
  paneIndex: number;
}

const props = defineProps<Props>();

const drawing = useDrawingStore();

const _selectedInPane = computed(() => {
  const selected = drawing.drawings.find((entry) => entry.id === drawing.selectedId);
  return selected !== undefined && selected.paneIndex === props.paneIndex;
});
</script>

<template>
  <div
    class="flex flex-col gap-1"
    role="toolbar"
    aria-label="Drawing tools"
    data-testid="drawing-toolbar"
  >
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
  </div>
</template>
