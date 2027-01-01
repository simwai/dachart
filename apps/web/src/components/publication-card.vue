<script setup lang="ts">
// One library feed row: title, author, what the script does, the
// symbols it is tagged for, and its boost and comment counts. The
// whole headline links to the script page; the author name links to
// the author's profile.
import { PhChatCircle, PhSparkle } from '@phosphor-icons/vue'
import { useI18n } from 'vue-i18n'

import { type PublicationSummaryView } from '@dachart/shared/publication-summary-view.interface.js'
import { libraryHref } from '../api/community-client'
import BoostButton from './boost-button.vue'

interface Props {
  publication: PublicationSummaryView
}

const props = defineProps<Props>()

const emit = defineEmits<{ boost: [id: string] }>()

const { t } = useI18n()
</script>

<template>
  <article
    class="flex flex-col gap-1.5 rounded-md border border-border bg-surface p-3"
    :data-testid="`publication-card-${props.publication.id}`"
  >
    <div class="flex flex-wrap items-center gap-2">
      <a
        class="text-title font-medium text-fg hover:text-accent"
        :href="libraryHref(`/script/${props.publication.id}`)"
      >
        {{ props.publication.title }}
      </a>
      <span
        v-if="props.publication.editorsPick"
        class="inline-flex items-center gap-1 rounded-full border border-border px-2 py-0.5 text-caption text-accent"
      >
        <PhSparkle :size="12" aria-hidden="true" />
        {{ t('community.editorsPick') }}
      </span>
      <span
        v-if="props.publication.kind"
        class="rounded-full border border-border px-2 py-0.5 text-caption text-muted"
      >
        {{ props.publication.kind }}
      </span>
    </div>
    <p class="text-body text-muted">
      {{ t('community.by', { author: '' }) }}
      <a
        class="text-fg hover:text-accent"
        :href="libraryHref(`/author/${props.publication.authorId}`)"
      >
        {{ props.publication.authorName }}
      </a>
      <template v-if="props.publication.originalAuthor">
        · {{ t('community.originalAuthor') }}: {{ props.publication.originalAuthor }}
      </template>
    </p>
    <p class="line-clamp-2 text-body text-fg">{{ props.publication.description }}</p>
    <div v-if="props.publication.symbols.length > 0" class="flex flex-wrap gap-1">
      <span
        v-for="symbol in props.publication.symbols"
        :key="symbol"
        class="rounded-full bg-surface-muted px-2 py-0.5 text-caption text-muted"
      >
        {{ symbol }}
      </span>
    </div>
    <div class="mt-1 flex items-center gap-4">
      <BoostButton
        :boosts="props.publication.boosts"
        :boosted-by-me="props.publication.boostedByMe"
        :publication-id="props.publication.id"
        @toggle="(id) => emit('boost', id)"
      />
      <span class="inline-flex items-center gap-1 text-caption text-muted">
        <PhChatCircle :size="14" aria-hidden="true" />
        {{ props.publication.comments }} {{ t('community.comments') }}
      </span>
    </div>
  </article>
</template>
