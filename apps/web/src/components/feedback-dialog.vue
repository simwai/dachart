<script setup lang="ts">
import { PhChatText, PhPaperPlaneTilt, PhX } from "@phosphor-icons/vue"
import { ref } from "vue"
import { useI18n } from "vue-i18n"

import type { FeedbackCategory } from "@dachart/shared/api-types.js"
import { useAuthStore } from "../stores/auth-store"
import { useFeedbackStore } from "../stores/feedback-store"
import AppButton from "./app-button.vue"

const emit = defineEmits<{ close: [] }>()

const { t } = useI18n()
const auth = useAuthStore()
const feedback = useFeedbackStore()

const _category = ref<FeedbackCategory>("bug")
const _message = ref("")
const _email = ref("")
const _sent = ref(false)

async function submit(): Promise<void> {
  const sent = await feedback.submit(
    _category.value,
    _message.value,
    auth.isAuthenticated ? undefined : _email.value === "" ? undefined : _email.value,
  )
  if (sent) {
    _sent.value = true
  }
}
</script>

<template>
  <section
    class="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3"
    data-testid="feedback-dialog"
    :aria-label="t('feedback.dialog.ariaLabel')"
    @click.self="emit('close')"
  >
    <div
      class="flex max-h-[calc(100dvh-2rem)] w-full max-w-md flex-col gap-3 overflow-y-auto rounded-[var(--radius-card)] border border-border bg-surface p-4 shadow-lg"
    >
      <div class="flex items-center gap-2">
        <PhChatText :size="18" aria-hidden="true" class="text-accent" />
        <h2 class="flex-1 text-body font-semibold">{{ t("feedback.dialog.title") }}</h2>
        <AppButton
          :icon="PhX"
          :tooltip="t('feedback.dialog.closeTooltip')"
          variant="ghost"
          testid="feedback-close"
          @click="emit('close')"
        />
      </div>
      <template v-if="_sent">
        <p class="text-body text-muted">
          {{ t("feedback.dialog.thanks") }}
        </p>
        <AppButton
          :icon="PhX"
          :label="t('feedback.dialog.close')"
          variant="primary"
          testid="feedback-done"
          @click="emit('close')"
        />
      </template>
      <form v-else class="flex flex-col gap-2" @submit.prevent="submit">
        <label class="flex flex-col gap-1 text-body text-muted">
          {{ t("feedback.dialog.kind") }}
          <select
            v-model="_category"
            class="rounded-md border border-border bg-surface-muted px-2 py-1.5 text-body text-fg outline-none focus:border-accent"
            data-testid="feedback-category"
          >
            <option value="bug">{{ t("feedback.dialog.categoryBug") }}</option>
            <option value="idea">{{ t("feedback.dialog.categoryIdea") }}</option>
            <option value="other">{{ t("feedback.dialog.categoryOther") }}</option>
          </select>
        </label>
        <label class="flex flex-col gap-1 text-body text-muted">
          {{ t("feedback.dialog.message") }}
          <textarea
            v-model="_message"
            required
            maxlength="4000"
            rows="5"
            class="rounded-md border border-border bg-surface-muted px-2 py-1.5 text-body text-fg outline-none focus:border-accent"
            data-testid="feedback-message"
            :placeholder="t('feedback.dialog.messagePlaceholder')"
          />
        </label>
        <label v-if="!auth.isAuthenticated" class="flex flex-col gap-1 text-body text-muted">
          {{ t("feedback.dialog.emailOptional") }}
          <input
            v-model="_email"
            type="email"
            autocomplete="email"
            class="rounded-md border border-border bg-surface-muted px-2 py-1.5 text-body text-fg outline-none focus:border-accent"
            data-testid="feedback-email"
          />
        </label>
        <p v-if="feedback.error" class="text-body text-danger" role="alert">{{ feedback.error }}</p>
        <AppButton
          :icon="PhPaperPlaneTilt"
          :label="t('feedback.dialog.send')"
          variant="primary"
          type="submit"
          :disabled="feedback.busy"
          testid="feedback-submit"
        />
      </form>
    </div>
  </section>
</template>
