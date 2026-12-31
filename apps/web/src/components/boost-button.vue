<script setup lang="ts">
// The boost button: the library's like currency. One account, one
// boost — the button toggles, and the count beside it is the
// publication's derived total, updated from the server's answer.
import { PhRocketLaunch } from '@phosphor-icons/vue'
import { useI18n } from 'vue-i18n'

import AppButton from './app-button.vue'

interface Props {
  boosts: number
  boostedByMe: boolean
  publicationId: string
}

const props = defineProps<Props>()

const emit = defineEmits<{ toggle: [id: string] }>()

const { t } = useI18n()
</script>

<template>
  <span class="inline-flex items-center gap-1.5">
    <AppButton
      :icon="PhRocketLaunch"
      :label="String(props.boosts)"
      :active="props.boostedByMe"
      :tooltip="props.boostedByMe ? t('community.boosted') : t('community.boost')"
      :testid="`boost-${props.publicationId}`"
      @click="emit('toggle', props.publicationId)"
    />
    <span class="text-caption text-muted">{{ t('community.boosts') }}</span>
  </span>
</template>
