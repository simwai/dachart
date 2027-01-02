<script setup lang="ts">
import {
  PhFloppyDisk,
  PhPlugsConnected,
  PhPulse,
  PhShieldCheck,
  PhTrash,
} from '@phosphor-icons/vue'
import { onMounted, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import type { DataSourceView } from '@dachart/shared/data-source-view.interface.js'
import AppButton from '../components/app-button.vue'
import { useAuthStore } from '../stores/auth-store'
import { useDataSourceStore } from '../stores/data-source-store'

const { t } = useI18n()
const auth = useAuthStore()
const dataSources = useDataSourceStore()

// Form state is per source and lives only here: the token field is
// write-only (the server never returns a stored token), so the input
// clears after every save and the section re-reads the masked view.
const _forms = reactive<Record<string, Record<string, string>>>({})
const _notice = ref<string | undefined>(undefined)

function formFor(source: DataSourceView): Record<string, string> {
  let form = _forms[source.source]
  if (form === undefined) {
    form = {}
    for (const field of source.credentialFields) {
      form[field.key] =
        field.kind === 'select' ? (source.environment ?? field.options[0]?.id ?? '') : ''
    }
    _forms[source.source] = form
  }
  return form
}

onMounted(async () => {
  const token = auth.accessToken
  if (token) {
    await dataSources.load(token)
  }
})

async function save(source: DataSourceView): Promise<void> {
  const token = auth.accessToken
  if (!token) {
    return
  }
  const saved = await dataSources.save(token, source.source, { ...formFor(source) })
  if (saved) {
    formFor(source)['token'] = ''
    _notice.value = t('dataSources.saved')
  }
}

async function disconnect(source: DataSourceView): Promise<void> {
  const token = auth.accessToken
  if (!token) {
    return
  }
  await dataSources.disconnect(token, source.source)
  _notice.value = t('dataSources.disconnected')
}

async function testConnection(source: DataSourceView): Promise<void> {
  const token = auth.accessToken
  if (!token) {
    return
  }
  _notice.value = undefined
  await dataSources.testConnection(token, source.source)
}
</script>

<template>
  <section
    v-if="auth.isAuthenticated"
    class="flex w-full max-w-xl flex-col gap-2 rounded-md border border-border bg-surface p-3"
    data-testid="data-sources-section"
    :aria-label="t('dataSources.ariaLabel')"
  >
    <h3 class="flex items-center gap-1.5 text-body font-semibold">
      <PhPlugsConnected :size="16" aria-hidden="true" /> {{ t('dataSources.title') }}
    </h3>
    <p class="text-caption text-muted">{{ t('dataSources.intro') }}</p>
    <p v-if="dataSources.error" class="text-body text-danger" role="alert">
      {{ dataSources.error }}
    </p>
    <p v-if="_notice" class="text-body text-muted" role="status">{{ _notice }}</p>
    <div
      v-for="source in dataSources.sources.filter((entry) => entry.requiresCredential)"
      :key="source.source"
      class="flex flex-col gap-2 rounded-md border border-border bg-surface-muted p-2"
      :data-testid="`data-source-${source.source}`"
    >
      <p class="flex items-center gap-1.5 text-body font-semibold">
        <PhShieldCheck :size="16" aria-hidden="true" />
        {{ source.displayName }}
        <span class="text-caption font-normal text-muted">
          {{
            source.connected
              ? `${t('dataSources.connected')} · ${t('dataSources.connectedAs', { hint: source.credentialHint ?? '' })}`
              : t('dataSources.notConnected')
          }}
        </span>
      </p>
      <p v-if="source.source === 'oanda'" class="text-caption text-muted">
        {{ t('dataSources.oandaNote') }}
      </p>
      <label
        v-for="field in source.credentialFields"
        :key="field.key"
        class="flex flex-col gap-1 text-body"
      >
        <span class="text-muted">{{ field.label }}</span>
        <select
          v-if="field.kind === 'select'"
          v-model="formFor(source)[field.key]"
          class="rounded-md border border-border bg-surface px-2 py-1.5 text-body text-fg outline-none focus:border-accent"
          :data-testid="`data-source-${source.source}-${field.key}`"
          :aria-label="field.label"
        >
          <option v-for="option in field.options" :key="option.id" :value="option.id">
            {{ option.label }}
          </option>
        </select>
        <input
          v-else
          v-model="formFor(source)[field.key]"
          type="password"
          autocomplete="off"
          class="rounded-md border border-border bg-surface px-2 py-1.5 text-body text-fg outline-none focus:border-accent"
          :data-testid="`data-source-${source.source}-${field.key}`"
          :aria-label="field.label"
          :placeholder="t('dataSources.tokenPlaceholder')"
        />
      </label>
      <div class="flex flex-wrap items-center gap-2">
        <AppButton
          :icon="PhFloppyDisk"
          :label="t('dataSources.save')"
          variant="primary"
          :testid="`data-source-${source.source}-save`"
          @click="save(source)"
        />
        <AppButton
          v-if="source.connected"
          :icon="PhPulse"
          :label="t('dataSources.test')"
          :testid="`data-source-${source.source}-test`"
          @click="testConnection(source)"
        />
        <AppButton
          v-if="source.connected"
          :icon="PhTrash"
          :label="t('dataSources.disconnect')"
          :testid="`data-source-${source.source}-disconnect`"
          @click="disconnect(source)"
        />
      </div>
      <p
        v-if="dataSources.testResult"
        class="text-body"
        :class="dataSources.testResult.ok ? 'text-muted' : 'text-danger'"
        role="status"
        :data-testid="`data-source-${source.source}-test-result`"
      >
        {{ dataSources.testResult.message }}
      </p>
    </div>
  </section>
</template>
