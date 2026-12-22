<script setup lang="ts">
// The layout bar: switch / rename / create / delete saved layouts, choose
// the pane count, and watch the auto-save status. Layout edits persist
// through the layout store (debounced) -- this bar only drives it.

import {
  PhCheck,
  PhColumns,
  PhFilePlus,
  PhGridFour,
  PhPlus,
  PhSpinner,
  PhSquare,
  PhTrash,
  PhWarning,
} from "@phosphor-icons/vue";
import { computed, ref, watch } from "vue";

import { MAX_PANES } from "../../shared/layout.js";
import { useLayoutStore } from "../stores/layout-store";
import AppButton from "./app-button.vue";

const layout = useLayoutStore();

const _nameDraft = ref(layout.name);

watch(
  () => layout.name,
  (value) => {
    _nameDraft.value = value;
  },
);

const _saveIcon = computed(() => {
  switch (layout.saveState) {
    case "saving":
      return PhSpinner;
    case "saved":
      return PhCheck;
    case "error":
      return PhWarning;
    default:
      return PhCheck;
  }
});

const _saveText = computed(() => {
  switch (layout.saveState) {
    case "saving":
      return "Saving…";
    case "saved":
      return "Saved";
    case "error":
      return "Save failed";
    default:
      return "";
  }
});

function onSwitch(event: Event): void {
  const value = (event.target as HTMLSelectElement).value;
  if (value !== "") {
    layout.activate(Number(value));
  }
}

function onRename(): void {
  const trimmed = _nameDraft.value.trim();
  if (trimmed.length > 0 && trimmed !== layout.name) {
    layout.rename(trimmed);
  } else {
    _nameDraft.value = layout.name;
  }
}
</script>

<template>
  <div class="flex flex-wrap items-center gap-1.5 px-1" data-testid="layout-bar">
    <select
      :value="layout.activeId === undefined ? '' : String(layout.activeId)"
      aria-label="Saved layouts"
      data-testid="layout-switcher"
      class="rounded-md border border-border bg-surface-muted px-1.5 py-1.5 text-[13px] text-fg"
      @change="onSwitch"
    >
      <option v-if="layout.activeId === undefined" value="">{{ layout.name }} (unsaved)</option>
      <option v-for="entry in layout.layouts" :key="entry.id" :value="String(entry.id)">
        {{ entry.name }}
      </option>
    </select>
    <input
      v-model="_nameDraft"
      type="text"
      aria-label="Layout name"
      data-testid="layout-name"
      maxlength="60"
      class="w-40 rounded-md border border-border bg-surface-muted px-2 py-1.5 text-[13px] text-fg outline-none focus:border-accent"
      @change="onRename"
      @keyup.enter="onRename"
    />
    <AppButton
      :icon="PhFilePlus"
      tooltip="New layout"
      testid="layout-new"
      @click="layout.startNew()"
    />
    <AppButton
      :icon="PhTrash"
      tooltip="Delete this layout"
      variant="danger"
      :disabled="layout.activeId === undefined"
      testid="layout-delete"
      @click="layout.removeActive()"
    />
    <span class="mx-1 h-5 w-px bg-border" aria-hidden="true" />
    <div class="flex gap-1" role="group" aria-label="Pane count">
      <AppButton
        :icon="PhSquare"
        tooltip="One pane"
        :active="layout.panes.length === 1"
        testid="panes-1"
        @click="layout.setPaneCount(1)"
      />
      <AppButton
        :icon="PhColumns"
        tooltip="Two panes"
        :active="layout.panes.length === 2"
        testid="panes-2"
        @click="layout.setPaneCount(2)"
      />
      <AppButton
        :icon="PhGridFour"
        tooltip="Four panes"
        :active="layout.panes.length === 4"
        testid="panes-4"
        @click="layout.setPaneCount(4)"
      />
      <AppButton
        :icon="PhPlus"
        tooltip="Add a pane"
        :disabled="layout.panes.length >= MAX_PANES"
        testid="panes-add"
        @click="layout.setPaneCount(layout.panes.length + 1)"
      />
    </div>
    <span
      v-if="_saveText"
      class="ml-1 flex items-center gap-1 text-xs"
      :class="layout.saveState === 'error' ? 'text-danger' : 'text-muted'"
      data-testid="save-status"
    >
      <component
        :is="_saveIcon"
        :size="14"
        :class="layout.saveState === 'saving' ? 'animate-spin' : ''"
        aria-hidden="true"
      />
      {{ _saveText }}
    </span>
  </div>
</template>
