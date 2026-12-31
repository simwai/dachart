<script setup lang="ts">
import { PhArrowClockwise, PhChatText, PhX } from '@phosphor-icons/vue'
import { onMounted } from 'vue'
import { useI18n } from 'vue-i18n'

import type { FeedbackCategory } from '@dachart/shared/api-types.js'
import AppButton from '../components/app-button.vue'
import { formatDateTime } from '../i18n'
import { useFeedbackStore } from '../stores/feedback-store'

const emit = defineEmits<{ close: [] }>()

const { t } = useI18n()
const feedback = useFeedbackStore()

function categoryLabel(category: FeedbackCategory): string {
  return category === 'bug'
    ? t('feedback.dialog.categoryBug')
    : category === 'idea'
      ? t('feedback.dialog.categoryIdea')
      : t('feedback.dialog.categoryOther')
}

// Server timestamps arrive as epoch-second strings; render them in
// the active locale instead of the browser default.
function formatCreatedAt(epochSeconds: string): string {
  return formatDateTime(new Date(Number(epochSeconds) * 1000))
}

onMounted(() => {
  void feedback.loadInbox()
})
</script>

<template>
  <section
    class="fixed inset-0 z-50 overflow-y-auto bg-app p-3"
    data-testid="feedback-inbox-view"
    :aria-label="t('feedback.inbox.title')"
  >
    <div class="mx-auto flex w-full max-w-[900px] flex-col gap-3">
      <header class="flex min-h-11 items-center gap-2">
        <PhChatText :size="20" aria-hidden="true" class="text-accent" />
        <h2 class="text-title font-semibold">{{ t('feedback.inbox.title') }}</h2>
        <span class="text-label text-muted">{{ t('feedback.inbox.newestFirst') }}</span>
        <span class="flex-1" />
        <AppButton
          :icon="PhX"
          :tooltip="t('feedback.inbox.closeTooltip')"
          testid="feedback-inbox-close"
          @click="emit('close')"
        />
      </header>
      <p v-if="feedback.inboxError" class="text-body text-danger" role="alert">
        {{ feedback.inboxError }}
      </p>
      <p
        v-else-if="!feedback.inboxBusy && feedback.inbox.length === 0"
        class="text-body text-muted"
      >
        {{ t('feedback.inbox.empty') }}
      </p>
      <article
        v-for="entry in feedback.inbox"
        :key="entry.id"
        class="flex flex-col gap-1 rounded-md border border-border bg-surface p-3"
        data-testid="feedback-inbox-entry"
      >
        <div class="flex flex-wrap items-center gap-2 text-label text-muted">
          <span class="font-semibold text-fg">{{ categoryLabel(entry.category) }}</span>
          <span>{{ entry.email ?? t('feedback.inbox.noEmail') }}</span>
          <span class="flex-1" />
          <span>{{ formatCreatedAt(entry.createdAt) }}</span>
        </div>
        <p class="text-body whitespace-pre-wrap">{{ entry.message }}</p>
      </article>
      <AppButton
        v-if="feedback.inboxHasMore"
        :icon="PhArrowClockwise"
        :label="t('feedback.inbox.loadOlder')"
        :disabled="feedback.inboxBusy"
        testid="feedback-inbox-more"
        @click="feedback.loadMoreInbox"
      />
    </div>
  </section>
</template>
