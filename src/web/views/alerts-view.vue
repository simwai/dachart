<script setup lang="ts">
import { PhBell, PhSignIn, PhUserPlus, PhX } from "@phosphor-icons/vue"
import { onMounted } from "vue"
import { useI18n } from "vue-i18n"

import AppButton from "../components/app-button.vue"
import PriceAlertsSection from "../components/price-alerts-section.vue"
import ScriptAlertsSection from "../components/script-alerts-section.vue"
import { useAlertStore } from "../stores/alert-store"
import { useAuthStore } from "../stores/auth-store"

interface Props {
  initialSymbolId?: string | undefined
  initialTimeframe?: string | undefined
}

const props = withDefaults(defineProps<Props>(), {
  initialSymbolId: undefined,
  initialTimeframe: undefined,
})

const emit = defineEmits<{ close: [] }>()

const { t } = useI18n()

const auth = useAuthStore()
const alerts = useAlertStore()

onMounted(async () => {
  const token = auth.accessToken
  if (token) {
    await alerts.load(token)
    await alerts.loadScriptAlerts(token)
    await alerts.loadSavedScripts(token)
  }
})
</script>

<template>
  <section
    class="fixed inset-0 z-50 overflow-y-auto bg-app p-3"
    data-testid="alerts-view"
    :aria-label="t('alerts.title')"
  >
    <div class="flex w-full flex-col gap-3">
      <header class="flex min-h-11 items-center gap-2">
        <PhBell :size="20" aria-hidden="true" class="text-accent" />
        <h2 class="text-title font-semibold">{{ t("alerts.title") }}</h2>
        <span class="text-label text-muted">{{ t("alerts.subtitle") }}</span>
        <span class="flex-1" />
        <AppButton
          :icon="PhX"
          :tooltip="t('alerts.closeTooltip')"
          testid="alerts-close"
          @click="emit('close')"
        />
      </header>
      <p v-if="alerts.error" class="text-body text-danger" role="alert">{{ alerts.error }}</p>
      <section
        v-if="!auth.isAuthenticated"
        class="flex w-full max-w-xl flex-col gap-2 rounded-md border border-border bg-surface p-3"
        data-testid="alert-guest-section"
        :aria-label="t('alerts.guest.ariaLabel')"
      >
        <h3 class="flex items-center gap-1.5 text-body font-semibold">
          <PhBell :size="16" aria-hidden="true" /> {{ t("alerts.guest.heading") }}
        </h3>
        <p class="text-body text-muted">
          {{ t("alerts.guest.body") }}
        </p>
        <p class="text-body text-muted">
          {{ t("alerts.guest.scriptNote") }}
        </p>
        <div class="flex flex-wrap gap-2">
          <AppButton
            :icon="PhUserPlus"
            :label="t('alerts.guest.createAccount')"
            variant="primary"
            testid="alert-guest-signup"
            @click="auth.requestAuthScreen('register')"
          />
          <AppButton
            :icon="PhSignIn"
            :label="t('alerts.guest.logIn')"
            variant="ghost"
            testid="alert-guest-login"
            @click="auth.requestAuthScreen('sign-in')"
          />
        </div>
      </section>
      <template v-if="auth.isAuthenticated">
        <PriceAlertsSection
          :initial-symbol-id="props.initialSymbolId"
          :initial-timeframe="props.initialTimeframe"
        />
        <ScriptAlertsSection
          :initial-symbol-id="props.initialSymbolId"
          :initial-timeframe="props.initialTimeframe"
        />
      </template>
    </div>
  </section>
</template>
