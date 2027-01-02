<script setup lang="ts">
import {
  PhCheck,
  PhCopy,
  PhKey,
  PhListChecks,
  PhListNumbers,
  PhPlugsConnected,
  PhQuotes,
  PhRobot,
  PhShieldCheck,
  PhSignIn,
  PhTrash,
  PhUserPlus,
  PhX,
} from '@phosphor-icons/vue'
import { computed, onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import { copyTextToClipboard } from '../utils/browser/clipboard'
import AppButton from '../components/app-button.vue'
import CommunityBestSection from '../components/community-best-section.vue'
import DataSourcesSection from '../components/data-sources-section.vue'
import { formatDateTime } from '../i18n'
import { useApiTokenStore } from '../stores/api-token-store'
import { useAuthStore } from '../stores/auth-store'

const emit = defineEmits<{ close: [] }>()

const { t } = useI18n()
const auth = useAuthStore()
const apiTokens = useApiTokenStore()

// Server timestamps arrive as epoch-second strings; render them in
// the active locale instead of the browser default.
function formatTimestamp(epochSeconds: string): string {
  return formatDateTime(new Date(Number(epochSeconds) * 1000))
}

const _tokenName = ref('')

onMounted(async () => {
  const token = auth.accessToken
  if (token) {
    await apiTokens.load(token)
  }
})

function createToken(): void {
  const token = auth.accessToken
  const name = _tokenName.value.trim()
  if (token && name.length > 0) {
    void apiTokens.create(token, name)
    _tokenName.value = ''
  }
}

function revokeToken(id: string): void {
  const token = auth.accessToken
  if (token) {
    void apiTokens.revoke(token, id)
  }
}

interface CopyFeedback {
  copied: boolean
  failed: boolean
  copy: (text: string) => Promise<void>
  reset: () => void
  dispose: () => void
}

// One copy-feedback state per copyable block on this page. The
// confirmation reverts on its own: latched, it would keep claiming a
// clipboard state the page can no longer know about. reactive() so
// templates read copied/failed unwrapped, like plain refs.
function createCopyFeedback(): CopyFeedback {
  const copied = ref(false)
  const failed = ref(false)
  let timer: ReturnType<typeof setTimeout> | undefined
  async function copy(text: string): Promise<void> {
    const result = await copyTextToClipboard(text)
    if (result.ok) {
      failed.value = false
      copied.value = true
      if (timer !== undefined) {
        clearTimeout(timer)
      }
      timer = setTimeout(() => {
        copied.value = false
      }, 2000)
    } else {
      copied.value = false
      failed.value = true
    }
  }
  function reset(): void {
    copied.value = false
    failed.value = false
  }
  function dispose(): void {
    if (timer !== undefined) {
      clearTimeout(timer)
    }
  }
  return reactive({ copied, failed, copy, reset, dispose })
}

const tokenCopy = createCopyFeedback()
const snippetCopy = createCopyFeedback()

function copyFreshToken(): void {
  const fresh = apiTokens.freshToken
  if (fresh !== undefined) {
    void tokenCopy.copy(fresh)
  }
}

// A newly created token starts with a clean copy state: feedback left
// over from a previous token would describe a string that is gone.
watch(
  () => apiTokens.freshToken,
  () => {
    tokenCopy.reset()
  },
)

onUnmounted(() => {
  tokenCopy.dispose()
  snippetCopy.dispose()
})

// The page is served by the same host that answers /api, so its origin
// is the address the MCP program must connect to. Local development is
// the exception: the web port only proxies the API, so the program
// should talk to the API port directly.
const _apiBase = computed(() => {
  const origin = window.location.origin
  if (origin === 'http://localhost:5173' || origin === 'http://127.0.0.1:5173') {
    return 'http://localhost:8787'
  }
  return origin
})

// The token and the program path stay placeholders on purpose: the
// token exists only in the user's hands (it is shown once, at
// creation), and the checkout folder differs per machine. Everything
// else in the block is final, including the API address of the DaChart
// instance serving this page.
const _configSnippet = computed(
  () => `{
  "mcpServers": {
    "dachart": {
      "command": "node",
      "args": ["/path/to/dachart/mcp/dist/index.js"],
      "env": {
        "DACHART_API_TOKEN": "PASTE-YOUR-TOKEN-HERE",
        "DACHART_API_BASE": "${_apiBase.value}"
      }
    }
  }
}`,
)

const buildCommands = 'npm install\nnpm run build'
</script>

<template>
  <section
    class="fixed inset-0 z-50 overflow-y-auto bg-app p-3"
    data-testid="mcp-view"
    :aria-label="t('mcp.ariaLabel')"
  >
    <div class="flex w-full flex-col gap-3">
      <header class="flex min-h-11 items-center gap-2">
        <PhPlugsConnected :size="20" aria-hidden="true" class="text-accent" />
        <h2 class="text-title font-semibold">{{ t('mcp.title') }}</h2>
        <span class="text-label text-muted">{{ t('mcp.subtitle') }}</span>
        <span class="flex-1" />
        <AppButton
          :icon="PhX"
          :tooltip="t('mcp.closeTooltip')"
          testid="mcp-close"
          @click="emit('close')"
        />
      </header>
      <p v-if="apiTokens.error" class="text-body text-danger" role="alert">{{ apiTokens.error }}</p>
      <section
        class="flex w-full max-w-xl flex-col gap-2 rounded-md border border-border bg-surface p-3"
        data-testid="mcp-guide-intro"
        :aria-label="t('mcp.guide.intro.ariaLabel')"
      >
        <h3 class="flex items-center gap-1.5 text-body font-semibold">
          <PhRobot :size="16" aria-hidden="true" /> {{ t('mcp.guide.intro.title') }}
        </h3>
        <p class="text-body leading-relaxed text-muted">{{ t('mcp.guide.intro.body') }}</p>
      </section>
      <section
        class="flex w-full max-w-xl flex-col gap-2 rounded-md border border-border bg-surface p-3"
        data-testid="mcp-guide-needs"
        :aria-label="t('mcp.guide.needs.ariaLabel')"
      >
        <h3 class="flex items-center gap-1.5 text-body font-semibold">
          <PhListChecks :size="16" aria-hidden="true" /> {{ t('mcp.guide.needs.title') }}
        </h3>
        <ul class="flex flex-col gap-1.5">
          <li class="flex gap-1.5 text-body leading-relaxed text-muted">
            <PhCheck :size="16" aria-hidden="true" class="mt-0.5 shrink-0 text-accent" />
            <span>{{ t('mcp.guide.needs.account') }}</span>
          </li>
          <li class="flex gap-1.5 text-body leading-relaxed text-muted">
            <PhCheck :size="16" aria-hidden="true" class="mt-0.5 shrink-0 text-accent" />
            <span>{{ t('mcp.guide.needs.program') }}</span>
          </li>
          <li class="flex gap-1.5 text-body leading-relaxed text-muted">
            <PhCheck :size="16" aria-hidden="true" class="mt-0.5 shrink-0 text-accent" />
            <span>{{ t('mcp.guide.needs.client') }}</span>
          </li>
        </ul>
      </section>
      <section
        class="flex w-full max-w-xl flex-col gap-3 rounded-md border border-border bg-surface p-3"
        data-testid="mcp-guide-setup"
        :aria-label="t('mcp.guide.setup.ariaLabel')"
      >
        <h3 class="flex items-center gap-1.5 text-body font-semibold">
          <PhListNumbers :size="16" aria-hidden="true" /> {{ t('mcp.guide.setup.title') }}
        </h3>
        <div class="flex flex-col gap-1">
          <h4 class="text-body font-semibold">{{ t('mcp.guide.setup.step1Title') }}</h4>
          <p class="text-body leading-relaxed text-muted">{{ t('mcp.guide.setup.step1Body') }}</p>
        </div>
        <div class="flex flex-col gap-1">
          <h4 class="text-body font-semibold">{{ t('mcp.guide.setup.step2Title') }}</h4>
          <p class="text-body leading-relaxed text-muted">{{ t('mcp.guide.setup.step2Body') }}</p>
        </div>
        <div class="flex flex-col gap-1">
          <h4 class="text-body font-semibold">{{ t('mcp.guide.setup.step3Title') }}</h4>
          <p class="text-body leading-relaxed text-muted">{{ t('mcp.guide.setup.step3Body') }}</p>
          <pre
            class="overflow-x-auto rounded-md bg-surface-muted p-2 font-mono text-caption leading-relaxed select-all"
            data-testid="mcp-build-commands"
            >{{ buildCommands }}</pre>
          <p class="text-body leading-relaxed text-muted">
            {{ t('mcp.guide.setup.step3After') }}
          </p>
        </div>
        <div class="flex flex-col gap-1">
          <h4 class="text-body font-semibold">{{ t('mcp.guide.setup.step4Title') }}</h4>
          <p class="text-body leading-relaxed text-muted">{{ t('mcp.guide.setup.step4Body') }}</p>
          <pre
            class="overflow-x-auto rounded-md bg-surface-muted p-2 font-mono text-caption leading-relaxed select-all"
            data-testid="mcp-config-snippet"
            >{{ _configSnippet }}</pre>
          <div class="flex flex-wrap items-center gap-2">
            <AppButton
              :icon="snippetCopy.copied ? PhCheck : PhCopy"
              :label="snippetCopy.copied ? t('mcp.tokens.copied') : t('mcp.tokens.copy')"
              testid="mcp-config-copy"
              @click="snippetCopy.copy(_configSnippet)"
            />
          </div>
          <p
            v-if="snippetCopy.failed"
            class="text-caption text-danger"
            role="alert"
            data-testid="mcp-config-copy-failed"
          >
            {{ t('mcp.guide.setup.copyFailed') }}
          </p>
          <ul class="flex flex-col gap-1.5">
            <li class="text-body leading-relaxed text-muted">
              {{ t('mcp.guide.setup.claudeDesktop') }}
            </li>
            <li class="text-body leading-relaxed text-muted">
              {{ t('mcp.guide.setup.claudeCode') }}
            </li>
            <li class="text-body leading-relaxed text-muted">
              {{ t('mcp.guide.setup.cursor') }}
            </li>
            <li class="text-body leading-relaxed text-muted">{{ t('mcp.guide.setup.other') }}</li>
          </ul>
          <p class="text-caption leading-relaxed text-muted">
            {{ t('mcp.guide.setup.webBaseNote') }}
          </p>
        </div>
        <div class="flex flex-col gap-1">
          <h4 class="text-body font-semibold">{{ t('mcp.guide.setup.step5Title') }}</h4>
          <p class="text-body leading-relaxed text-muted">{{ t('mcp.guide.setup.step5Body') }}</p>
        </div>
      </section>
      <section
        v-if="!auth.isAuthenticated"
        class="flex w-full max-w-xl flex-col gap-2 rounded-md border border-border bg-surface p-3"
        data-testid="mcp-guest-section"
        :aria-label="t('mcp.guest.ariaLabel')"
      >
        <h3 class="flex items-center gap-1.5 text-body font-semibold">
          <PhKey :size="16" aria-hidden="true" /> {{ t('mcp.guest.title') }}
        </h3>
        <p class="text-body text-muted">
          {{ t('mcp.guest.body') }}
        </p>
        <div class="flex flex-wrap gap-2">
          <AppButton
            :icon="PhUserPlus"
            :label="t('mcp.guest.createAccount')"
            variant="primary"
            testid="mcp-guest-signup"
            @click="auth.requestAuthScreen('register')"
          />
          <AppButton
            :icon="PhSignIn"
            :label="t('mcp.guest.logIn')"
            variant="ghost"
            testid="mcp-guest-login"
            @click="auth.requestAuthScreen('sign-in')"
          />
        </div>
      </section>
      <section
        v-if="auth.isAuthenticated"
        class="flex w-full max-w-xl flex-col gap-2 rounded-md border border-border bg-surface p-3"
        data-testid="api-token-section"
        :aria-label="t('mcp.tokens.ariaLabel')"
      >
        <h3 class="flex items-center gap-1.5 text-body font-semibold">
          <PhKey :size="16" aria-hidden="true" /> {{ t('mcp.tokens.title') }}
        </h3>
        <p class="text-caption text-muted">
          {{ t('mcp.tokens.description') }}
        </p>
        <div
          v-if="apiTokens.freshToken"
          class="flex flex-col gap-1 rounded-md border border-accent bg-surface-muted p-2"
          data-testid="api-token-fresh"
        >
          <span class="text-caption font-semibold">{{ t('mcp.tokens.copyNow') }}</span>
          <code class="numeric text-caption break-all select-all">{{ apiTokens.freshToken }}</code>
          <div class="flex flex-wrap items-center gap-2">
            <AppButton
              :icon="tokenCopy.copied ? PhCheck : PhCopy"
              :label="tokenCopy.copied ? t('mcp.tokens.copied') : t('mcp.tokens.copy')"
              testid="api-token-copy"
              @click="copyFreshToken"
            />
            <AppButton
              :icon="PhX"
              :label="t('mcp.tokens.dismiss')"
              testid="api-token-dismiss"
              @click="apiTokens.dismissFreshToken()"
            />
          </div>
          <p
            v-if="tokenCopy.failed"
            class="text-caption text-danger"
            role="alert"
            data-testid="api-token-copy-failed"
          >
            {{ t('mcp.tokens.copyFailed') }}
          </p>
        </div>
        <label class="flex flex-col gap-1 text-body">
          <span class="text-muted">{{ t('mcp.tokens.nameLabel') }}</span>
          <input
            v-model="_tokenName"
            type="text"
            maxlength="60"
            class="rounded-md border border-border bg-surface-muted px-2 py-1.5 text-body text-fg outline-none focus:border-accent"
            data-testid="api-token-name"
            :aria-label="t('mcp.tokens.nameLabel')"
            :placeholder="t('mcp.tokens.namePlaceholder')"
            @keyup.enter="createToken"
          />
        </label>
        <AppButton
          :icon="PhKey"
          :label="t('mcp.tokens.create')"
          variant="primary"
          testid="api-token-create"
          :disabled="_tokenName.trim().length === 0"
          @click="createToken"
        />
        <ul class="flex flex-col gap-1">
          <li
            v-for="entry in apiTokens.tokens"
            :key="entry.id"
            class="flex min-h-11 items-center gap-2 rounded-md border border-border px-2 py-1"
          >
            <span class="min-w-0 flex-1">
              <span class="block truncate text-body">{{ entry.name }}</span>
              <span class="block truncate text-caption text-muted">
                {{ t('mcp.tokens.created', { date: formatTimestamp(entry.createdAt) }) }}
                <template v-if="entry.lastUsedAt">
                  ·
                  {{ t('mcp.tokens.lastUsed', { date: formatTimestamp(entry.lastUsedAt) }) }}
                </template>
                <template v-if="entry.revokedAt"> · {{ t('mcp.tokens.revoked') }}</template>
              </span>
            </span>
            <AppButton
              v-if="!entry.revokedAt"
              :icon="PhTrash"
              :tooltip="t('mcp.tokens.revokeTooltip')"
              variant="danger"
              :testid="`api-token-revoke-${entry.id}`"
              @click="revokeToken(entry.id)"
            />
          </li>
        </ul>
      </section>
      <DataSourcesSection />
      <CommunityBestSection />
      <section
        class="flex w-full max-w-xl flex-col gap-2 rounded-md border border-border bg-surface p-3"
        data-testid="mcp-guide-examples"
        :aria-label="t('mcp.guide.examples.ariaLabel')"
      >
        <h3 class="flex items-center gap-1.5 text-body font-semibold">
          <PhQuotes :size="16" aria-hidden="true" /> {{ t('mcp.guide.examples.title') }}
        </h3>
        <p class="text-body text-muted">{{ t('mcp.guide.examples.intro') }}</p>
        <ul class="flex flex-col gap-1.5">
          <li class="rounded-md bg-surface-muted px-2 py-1.5 text-body">
            {{ t('mcp.guide.examples.openChart') }}
          </li>
          <li class="rounded-md bg-surface-muted px-2 py-1.5 text-body">
            {{ t('mcp.guide.examples.createLayout') }}
          </li>
          <li class="rounded-md bg-surface-muted px-2 py-1.5 text-body">
            {{ t('mcp.guide.examples.watchlist') }}
          </li>
          <li class="rounded-md bg-surface-muted px-2 py-1.5 text-body">
            {{ t('mcp.guide.examples.results') }}
          </li>
        </ul>
      </section>
      <section
        class="flex w-full max-w-xl flex-col gap-2 rounded-md border border-border bg-surface p-3"
        data-testid="mcp-guide-scope"
        :aria-label="t('mcp.guide.scope.ariaLabel')"
      >
        <h3 class="flex items-center gap-1.5 text-body font-semibold">
          <PhShieldCheck :size="16" aria-hidden="true" /> {{ t('mcp.guide.scope.title') }}
        </h3>
        <p class="text-body font-semibold">{{ t('mcp.guide.scope.canTitle') }}</p>
        <ul class="flex flex-col gap-1.5">
          <li class="flex gap-1.5 text-body leading-relaxed text-muted">
            <PhCheck :size="16" aria-hidden="true" class="mt-0.5 shrink-0 text-accent" />
            <span>{{ t('mcp.guide.scope.canLayouts') }}</span>
          </li>
          <li class="flex gap-1.5 text-body leading-relaxed text-muted">
            <PhCheck :size="16" aria-hidden="true" class="mt-0.5 shrink-0 text-accent" />
            <span>{{ t('mcp.guide.scope.canScripts') }}</span>
          </li>
          <li class="flex gap-1.5 text-body leading-relaxed text-muted">
            <PhCheck :size="16" aria-hidden="true" class="mt-0.5 shrink-0 text-accent" />
            <span>{{ t('mcp.guide.scope.canDrawings') }}</span>
          </li>
          <li class="flex gap-1.5 text-body leading-relaxed text-muted">
            <PhCheck :size="16" aria-hidden="true" class="mt-0.5 shrink-0 text-accent" />
            <span>{{ t('mcp.guide.scope.canResults') }}</span>
          </li>
        </ul>
        <p class="text-body font-semibold">{{ t('mcp.guide.scope.cannotTitle') }}</p>
        <ul class="flex flex-col gap-1.5">
          <li class="flex gap-1.5 text-body leading-relaxed text-muted">
            <PhX :size="16" aria-hidden="true" class="mt-0.5 shrink-0 text-danger" />
            <span>{{ t('mcp.guide.scope.cannotDelete') }}</span>
          </li>
          <li class="flex gap-1.5 text-body leading-relaxed text-muted">
            <PhX :size="16" aria-hidden="true" class="mt-0.5 shrink-0 text-danger" />
            <span>{{ t('mcp.guide.scope.cannotTrade') }}</span>
          </li>
          <li class="flex gap-1.5 text-body leading-relaxed text-muted">
            <PhX :size="16" aria-hidden="true" class="mt-0.5 shrink-0 text-danger" />
            <span>{{ t('mcp.guide.scope.cannotAccounts') }}</span>
          </li>
        </ul>
        <p class="text-body leading-relaxed text-muted">{{ t('mcp.guide.scope.tokenNote') }}</p>
      </section>
    </div>
  </section>
</template>
