<script setup lang="ts">
import {
  PhCheck,
  PhColumns,
  PhDotsThreeVertical,
  PhFilePlus,
  PhFolderOpen,
  PhGridFour,
  PhPlus,
  PhSpinner,
  PhSquare,
  PhTrash,
  PhWarning,
} from "@phosphor-icons/vue"
import { computed, ref, watch } from "vue"

import { MAX_PANES } from "../../shared/layout.js"
import { useLayoutMode } from "../composables/use-layout-mode"
import { useLayoutStore } from "../stores/layout-store"
import AppButton from "./app-button.vue"

const layout = useLayoutStore()
const { isDesktop: _isDesktop } = useLayoutMode()

const _nameDraft = ref(layout.name)
const _actionsOpen = ref(false)
const _loadOpen = ref(false)

watch(
  () => layout.name,
  (value) => {
    _nameDraft.value = value
  },
)

watch(_isDesktop, (desktop) => {
  if (desktop) {
    _actionsOpen.value = false
  }
})

const _saveIcon = computed(() => {
  switch (layout.saveState) {
    case "saving":
      return PhSpinner
    case "saved":
      return PhCheck
    case "error":
      return PhWarning
    default:
      return PhCheck
  }
})

const _saveText = computed(() => {
  switch (layout.saveState) {
    case "saving":
      return "Saving…"
    case "saved":
      return "Saved"
    case "error":
      return "Save failed"
    default:
      return ""
  }
})

function onLoad(id: string): void {
  _loadOpen.value = false
  layout.activate(id)
}

function onRename(): void {
  const trimmed = _nameDraft.value.trim()
  if (trimmed.length > 0 && trimmed !== layout.name) {
    layout.rename(trimmed)
  } else {
    _nameDraft.value = layout.name
  }
}
</script>

<template>
  <div
    class="layout-toolbar relative flex max-w-full min-w-0 flex-1 flex-wrap items-center gap-1.5"
    data-testid="layout-bar"
  >
    <div class="relative min-w-0 shrink max-[1100px]:flex-1">
      <AppButton
        class="layout-load-button"
        :icon="PhFolderOpen"
        label="Load layout"
        :active="_loadOpen"
        testid="layout-load"
        @click="_loadOpen = !_loadOpen"
      />
      <template v-if="_loadOpen">
        <button
          type="button"
          class="fixed inset-0 z-40 h-full w-full cursor-default"
          aria-label="Close layout list"
          data-testid="layout-load-backdrop"
          @click="_loadOpen = false"
        />
        <div
          class="absolute top-full left-0 z-50 mt-1 flex max-h-[60dvh] w-64 max-w-[calc(100vw-1rem)] flex-col gap-0.5 overflow-y-auto rounded-md border border-border bg-surface p-1 shadow-lg"
          data-testid="layout-load-menu"
          role="menu"
          aria-label="Load layout"
        >
          <p v-if="layout.layouts.length === 0" class="px-2 py-1.5 text-[13px] text-muted">
            No saved layouts yet
          </p>
          <button
            v-for="entry in layout.layouts"
            :key="entry.id"
            type="button"
            class="layout-load-row"
            :data-testid="`layout-load-item-${entry.id}`"
            role="menuitem"
            @click="onLoad(entry.id)"
          >
            <span class="min-w-0 flex-1 truncate">{{ entry.name }}</span>
            <PhCheck v-if="entry.id === layout.activeId" :size="16" aria-hidden="true" />
          </button>
        </div>
      </template>
    </div>

    <template v-if="_isDesktop">
      <input
        v-model="_nameDraft"
        type="text"
        aria-label="Layout name"
        data-testid="layout-name"
        maxlength="60"
        class="w-32 min-w-0 rounded-md border border-border bg-surface-muted px-2 py-1.5 text-[13px] text-fg outline-none focus:border-accent"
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
      <span class="mx-0.5 h-5 w-px bg-border" aria-hidden="true" />
      <div class="flex gap-0.5" role="group" aria-label="Pane count">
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
        class="ml-0.5 flex items-center gap-1 text-xs whitespace-nowrap"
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
    </template>

    <template v-else>
      <AppButton
        class="max-[768px]:hidden"
        :icon="PhDotsThreeVertical"
        tooltip="Layout actions"
        :active="_actionsOpen"
        testid="layout-actions"
        @click="_actionsOpen = !_actionsOpen"
      />
      <div
        v-if="_actionsOpen"
        class="absolute top-full right-0 z-50 mt-1 flex w-80 max-w-[calc(100vw-1rem)] flex-col gap-2 rounded-md border border-border bg-surface p-2 shadow-lg"
        data-testid="layout-actions-menu"
      >
        <label class="flex flex-col gap-1 text-[13px] text-muted">
          Layout name
          <input
            v-model="_nameDraft"
            type="text"
            aria-label="Layout name"
            data-testid="layout-name"
            maxlength="60"
            class="w-full min-w-0 rounded-md border border-border bg-surface-muted px-2 py-1.5 text-[13px] text-fg outline-none focus:border-accent"
            @change="onRename"
            @keyup.enter="onRename"
          />
        </label>
        <div class="grid grid-cols-2 gap-1">
          <AppButton
            :icon="PhFilePlus"
            label="New layout"
            testid="layout-new"
            @click="layout.startNew()"
          />
          <AppButton
            :icon="PhTrash"
            label="Delete layout"
            variant="danger"
            :disabled="layout.activeId === undefined"
            testid="layout-delete"
            @click="layout.removeActive()"
          />
        </div>
        <div class="flex items-center gap-1">
          <span class="mr-1 text-[13px] text-muted">Panes</span>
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
        </div>
        <span
          v-if="_saveText"
          class="flex items-center gap-1 text-xs"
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
  </div>
</template>

<style scoped>
.layout-load-row {
  display: flex;
  width: 100%;
  min-height: 36px;
  align-items: center;
  gap: 0.5rem;
  border-radius: 0.375rem;
  padding: 0 0.5rem;
  text-align: left;
  font-size: 13px;
  color: var(--color-text);
}

.layout-load-row:hover {
  background: var(--color-surface-muted);
}

@media (max-width: 1100px) {
  .layout-load-row {
    min-height: 44px;
  }
}

@media (min-width: 1101px) {
  .layout-toolbar {
    height: 40px;
    flex-wrap: nowrap;
  }

  .layout-toolbar select,
  .layout-toolbar input {
    height: 32px;
    min-height: 32px;
    padding-top: 0;
    padding-bottom: 0;
  }

  .layout-toolbar :deep(.app-button) {
    width: 32px;
    height: 32px;
    min-width: 32px;
    min-height: 32px;
    padding-top: 0;
    padding-bottom: 0;
  }

  /* The Load layout button carries a text label, so the icon-button
     square rule must not squeeze it. */
  .layout-toolbar :deep(.app-button.layout-load-button) {
    width: auto;
    min-width: 32px;
    padding-left: 0.5rem;
    padding-right: 0.5rem;
  }
}

@media (max-width: 1100px) {
  .layout-toolbar {
    min-height: 44px;
  }
}
</style>
