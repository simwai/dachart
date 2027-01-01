<script setup lang="ts">
import {
  PhCheck,
  PhColumns,
  PhCopy,
  PhDotsThreeVertical,
  PhFilePlus,
  PhFolderOpen,
  PhGridFour,
  PhPlus,
  PhShareNetwork,
  PhSpinner,
  PhSquare,
  PhTrash,
  PhWarning,
} from '@phosphor-icons/vue'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import { MAX_PANES } from '@dachart/shared/layout.js'
import { copyTextToClipboard } from '../utils/browser/clipboard'
import { formatDate } from '../i18n'
import { EXAMPLE_LAYOUTS } from '../utils/examples/example-layouts'
import { type ExampleLayout } from '../utils/examples/example-layout.interface'
import { useLayoutMode } from '../composables/use-layout-mode'
import { useAuthStore } from '../stores/auth-store'
import { useLayoutStore } from '../stores/layout-store'
import { useShareStore } from '../stores/share-store'
import AppButton from './app-button.vue'

const { t } = useI18n()

const layout = useLayoutStore()
const auth = useAuthStore()
const share = useShareStore()
const { isDesktop: _isDesktop } = useLayoutMode()

const _nameDraft = ref(layout.name)
const _actionsOpen = ref(false)
const _loadOpen = ref(false)
const _shareOpen = ref(false)
const _copied = ref(false)

watch(_shareOpen, (open) => {
  if (open) {
    _copied.value = false
    share.clearCreatedUrl()
    const token = auth.accessToken
    const layoutId = layout.activeId
    if (token && layoutId !== undefined) {
      void share.loadLinks(token, layoutId)
    }
  }
})

async function onCreateShare(): Promise<void> {
  const token = auth.accessToken
  const layoutId = layout.activeId
  if (!token || layoutId === undefined) {
    return
  }
  await share.createLink(token, layoutId)
}

async function onCopyShareUrl(): Promise<void> {
  const url = share.createdUrl
  if (url === undefined) {
    return
  }
  const copied = await copyTextToClipboard(url)
  _copied.value = copied.ok
}

async function onRevokeShare(shareId: string): Promise<void> {
  const token = auth.accessToken
  const layoutId = layout.activeId
  if (!token || layoutId === undefined) {
    return
  }
  await share.revokeLink(token, layoutId, shareId)
}

function shareCreatedLabel(createdAt: string): string {
  const seconds = Number(createdAt)
  return Number.isFinite(seconds) && seconds > 0 ? formatDate(new Date(seconds * 1000)) : createdAt
}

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
    case 'saving':
      return PhSpinner
    case 'saved':
      return PhCheck
    case 'error':
      return PhWarning
    default:
      return PhCheck
  }
})

const _saveText = computed(() => {
  switch (layout.saveState) {
    case 'saving':
      return t('layout.saving')
    case 'saved':
      return t('layout.saved')
    case 'error':
      return t('layout.saveFailed')
    default:
      return ''
  }
})

function onLoad(id: string): void {
  _loadOpen.value = false
  layout.activate(id)
}

function onLoadExample(example: ExampleLayout): void {
  _loadOpen.value = false
  layout.loadExample(example)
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
    class="layout-toolbar relative flex max-w-full min-w-0 flex-1 flex-wrap items-center gap-1"
    data-testid="layout-bar"
  >
    <div class="relative min-w-0 shrink max-[1100px]:flex-1">
      <AppButton
        class="layout-load-button"
        :icon="PhFolderOpen"
        :label="t('layout.loadLayout')"
        :active="_loadOpen"
        testid="layout-load"
        @click="_loadOpen = !_loadOpen"
      />
      <template v-if="_loadOpen">
        <button
          type="button"
          class="fixed inset-0 z-40 h-full w-full cursor-default"
          :aria-label="t('layout.closeLayoutList')"
          data-testid="layout-load-backdrop"
          @click="_loadOpen = false"
        />
        <div
          class="absolute top-full left-0 z-50 mt-1 flex max-h-[60dvh] w-64 max-w-[calc(100vw-1rem)] flex-col gap-0.5 overflow-y-auto rounded-md border border-border bg-surface p-1 shadow-lg"
          data-testid="layout-load-menu"
          role="menu"
          :aria-label="t('layout.loadLayout')"
        >
          <p v-if="layout.layouts.length === 0" class="px-2 py-1.5 text-body text-muted">
            {{ t('layout.noSavedLayouts') }}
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
          <p class="px-2 pt-2 pb-0.5 text-caption font-medium tracking-label text-muted uppercase">
            {{ t('layout.examples') }}
          </p>
          <button
            v-for="example in EXAMPLE_LAYOUTS"
            :key="example.id"
            type="button"
            class="layout-load-row"
            :data-testid="`layout-example-${example.id}`"
            role="menuitem"
            @click="onLoadExample(example)"
          >
            <span class="min-w-0 flex-1 truncate">{{ example.name }}</span>
            <span class="shrink-0 rounded border border-border px-1 py-px text-caption text-muted">
              {{ t('layout.example') }}
            </span>
          </button>
        </div>
      </template>
    </div>

    <div class="relative shrink-0">
      <AppButton
        :icon="PhShareNetwork"
        :tooltip="t('layout.shareLayout')"
        :active="_shareOpen"
        :disabled="layout.activeId === undefined"
        testid="layout-share"
        @click="_shareOpen = !_shareOpen"
      />
      <template v-if="_shareOpen">
        <button
          type="button"
          class="fixed inset-0 z-40 h-full w-full cursor-default"
          :aria-label="t('layout.closeSharePanel')"
          data-testid="layout-share-backdrop"
          @click="_shareOpen = false"
        />
        <div
          class="absolute top-full left-0 z-50 mt-1 flex w-80 max-w-[calc(100vw-1rem)] flex-col gap-2 rounded-md border border-border bg-surface p-2 shadow-lg"
          data-testid="layout-share-menu"
          role="dialog"
          :aria-label="t('layout.shareLayout')"
        >
          <p class="text-body text-muted">
            {{ t('layout.shareNote') }}
          </p>
          <AppButton
            :icon="PhShareNetwork"
            :label="t('layout.createShareLink')"
            :disabled="share.busy"
            testid="share-create"
            @click="onCreateShare"
          />
          <div v-if="share.createdUrl" class="flex items-center gap-1">
            <input
              :value="share.createdUrl"
              type="text"
              readonly
              :aria-label="t('layout.shareLink')"
              data-testid="share-url"
              class="min-w-0 flex-1 rounded-md border border-border bg-surface-muted px-2 py-1.5 text-label text-fg outline-none"
            />
            <AppButton
              :icon="_copied ? PhCheck : PhCopy"
              :label="_copied ? t('common.copied') : t('common.copy')"
              testid="share-copy"
              @click="onCopyShareUrl"
            />
          </div>
          <p v-if="share.error" class="text-body text-danger" role="alert">{{ share.error }}</p>
          <div v-if="share.links.length > 0" class="flex flex-col gap-1">
            <div
              v-for="link in share.links"
              :key="link.id"
              class="flex items-center gap-2 text-body"
              :data-testid="`share-link-${link.id}`"
            >
              <span class="min-w-0 flex-1 truncate">
                {{ t('layout.linkFrom', { date: shareCreatedLabel(link.createdAt) }) }}
              </span>
              <span v-if="link.revokedAt" class="text-muted">{{ t('layout.revoked') }}</span>
              <button
                v-else
                type="button"
                class="text-danger"
                :data-testid="`share-revoke-${link.id}`"
                @click="onRevokeShare(link.id)"
              >
                {{ t('layout.revoke') }}
              </button>
            </div>
          </div>
        </div>
      </template>
    </div>

    <template v-if="_isDesktop">
      <input
        v-model="_nameDraft"
        type="text"
        :aria-label="t('layout.layoutName')"
        data-testid="layout-name"
        maxlength="60"
        class="w-32 min-w-0 rounded-md border border-border bg-surface-muted px-2 py-1.5 text-body text-fg outline-none focus:border-accent"
        @change="onRename"
        @keyup.enter="onRename"
      />
      <AppButton
        :icon="PhFilePlus"
        :tooltip="t('layout.newLayout')"
        testid="layout-new"
        @click="layout.startNew()"
      />
      <AppButton
        :icon="PhTrash"
        :tooltip="t('layout.deleteThisLayout')"
        variant="danger"
        :disabled="layout.activeId === undefined"
        testid="layout-delete"
        @click="layout.removeActive()"
      />
      <span class="mx-0.5 h-5 w-px bg-border" aria-hidden="true" />
      <div class="flex gap-0.5" role="group" :aria-label="t('layout.paneCount')">
        <AppButton
          :icon="PhSquare"
          :tooltip="t('layout.onePane')"
          :active="layout.panes.length === 1"
          testid="panes-1"
          @click="layout.setPaneCount(1)"
        />
        <AppButton
          :icon="PhColumns"
          :tooltip="t('layout.twoPanes')"
          :active="layout.panes.length === 2"
          testid="panes-2"
          @click="layout.setPaneCount(2)"
        />
        <AppButton
          :icon="PhGridFour"
          :tooltip="t('layout.fourPanes')"
          :active="layout.panes.length === 4"
          testid="panes-4"
          @click="layout.setPaneCount(4)"
        />
        <AppButton
          :icon="PhPlus"
          :tooltip="t('layout.addPane')"
          :disabled="layout.panes.length >= MAX_PANES"
          testid="panes-add"
          @click="layout.setPaneCount(layout.panes.length + 1)"
        />
      </div>
      <span
        v-if="_saveText"
        class="ml-0.5 flex items-center gap-1 text-label whitespace-nowrap"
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
        :tooltip="t('layout.layoutActions')"
        :active="_actionsOpen"
        testid="layout-actions"
        @click="_actionsOpen = !_actionsOpen"
      />
      <div
        v-if="_actionsOpen"
        class="absolute top-full right-0 z-50 mt-1 flex w-80 max-w-[calc(100vw-1rem)] flex-col gap-2 rounded-md border border-border bg-surface p-2 shadow-lg"
        data-testid="layout-actions-menu"
      >
        <label class="flex flex-col gap-1 text-body text-muted">
          {{ t('layout.layoutName') }}
          <input
            v-model="_nameDraft"
            type="text"
            :aria-label="t('layout.layoutName')"
            data-testid="layout-name"
            maxlength="60"
            class="w-full min-w-0 rounded-md border border-border bg-surface-muted px-2 py-1.5 text-body text-fg outline-none focus:border-accent"
            @change="onRename"
            @keyup.enter="onRename"
          />
        </label>
        <div class="grid grid-cols-2 gap-1">
          <AppButton
            :icon="PhFilePlus"
            :label="t('layout.newLayout')"
            testid="layout-new"
            @click="layout.startNew()"
          />
          <AppButton
            :icon="PhTrash"
            :label="t('layout.deleteLayout')"
            variant="danger"
            :disabled="layout.activeId === undefined"
            testid="layout-delete"
            @click="layout.removeActive()"
          />
        </div>
        <div class="flex items-center gap-1">
          <span class="mr-1 text-body text-muted">{{ t('layout.panes') }}</span>
          <div class="flex gap-1" role="group" :aria-label="t('layout.paneCount')">
            <AppButton
              :icon="PhSquare"
              :tooltip="t('layout.onePane')"
              :active="layout.panes.length === 1"
              testid="panes-1"
              @click="layout.setPaneCount(1)"
            />
            <AppButton
              :icon="PhColumns"
              :tooltip="t('layout.twoPanes')"
              :active="layout.panes.length === 2"
              testid="panes-2"
              @click="layout.setPaneCount(2)"
            />
            <AppButton
              :icon="PhGridFour"
              :tooltip="t('layout.fourPanes')"
              :active="layout.panes.length === 4"
              testid="panes-4"
              @click="layout.setPaneCount(4)"
            />
            <AppButton
              :icon="PhPlus"
              :tooltip="t('layout.addPane')"
              :disabled="layout.panes.length >= MAX_PANES"
              testid="panes-add"
              @click="layout.setPaneCount(layout.panes.length + 1)"
            />
          </div>
        </div>
        <span
          v-if="_saveText"
          class="flex items-center gap-1 text-label"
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
  font-size: var(--text-body);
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
    height: 36px;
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
