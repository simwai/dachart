<script setup lang="ts">
// Flat comments under a script page: newest first, one level, no
// threads in v1 — the conversation stays readable without a tree.
// Signed-out readers see the list and a sign-in note where the form
// would be.
import { PhChatCircle, PhPaperPlaneRight } from '@phosphor-icons/vue'
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'

import { type PublicationCommentView } from '@dachart/shared/publication-comment-view.interface.js'
import { libraryHref } from '../api/community-client'
import { formatDateTime } from '../i18n'
import { useAuthStore } from '../stores/auth-store'
import AppButton from './app-button.vue'

interface Props {
  comments: readonly PublicationCommentView[]
  nextCursor: string | null
  publicationId: string
}

const props = defineProps<Props>()

const emit = defineEmits<{
  submit: [body: string]
  loadMore: []
}>()

const { t } = useI18n()
const auth = useAuthStore()

const _draft = ref('')

function onSubmit(): void {
  const body = _draft.value.trim()
  if (body === '') {
    return
  }
  emit('submit', body)
  _draft.value = ''
}

function dateLabel(epochSeconds: string): string {
  return formatDateTime(new Date(Number(epochSeconds) * 1000))
}
</script>

<template>
  <section class="flex flex-col gap-3" data-testid="comment-section">
    <h2 class="flex items-center gap-2 text-title font-medium">
      <PhChatCircle :size="18" aria-hidden="true" />
      {{ t('community.comments') }}
    </h2>
    <form v-if="auth.isAuthenticated" class="flex items-start gap-2" @submit.prevent="onSubmit">
      <textarea
        v-model="_draft"
        class="min-h-11 flex-1 rounded-md border border-border bg-surface px-2 py-1.5 text-body text-fg"
        rows="2"
        maxlength="2000"
        :placeholder="t('community.commentPlaceholder')"
        :aria-label="t('community.commentPlaceholder')"
      />
      <AppButton
        :icon="PhPaperPlaneRight"
        :label="t('community.commentSubmit')"
        variant="primary"
        type="submit"
        testid="comment-submit"
      />
    </form>
    <p v-else class="text-body text-muted">{{ t('community.signInToComment') }}</p>
    <ul class="flex flex-col gap-2">
      <li
        v-for="comment in props.comments"
        :key="comment.id"
        class="rounded-md border border-border bg-surface p-2.5"
      >
        <p class="text-caption text-muted">
          <a class="text-fg hover:text-accent" :href="libraryHref(`/author/${comment.authorId}`)">
            {{ comment.authorName }}
          </a>
          · {{ dateLabel(comment.createdAt) }}
        </p>
        <p class="mt-1 text-body whitespace-pre-wrap">{{ comment.body }}</p>
      </li>
    </ul>
    <AppButton
      v-if="props.nextCursor !== null"
      :icon="PhChatCircle"
      :label="t('community.loadMoreComments')"
      testid="comments-more"
      @click="emit('loadMore')"
    />
  </section>
</template>
