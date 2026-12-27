<script setup lang="ts">
import { PhCheck, PhCopy, PhKey, PhPlugsConnected, PhTrash, PhX } from "@phosphor-icons/vue"
import { onMounted, onUnmounted, ref, watch } from "vue"

import { copyTextToClipboard } from "../clipboard"
import AppButton from "../components/app-button.vue"
import { useApiTokenStore } from "../stores/api-token-store"
import { useAuthStore } from "../stores/auth-store"

const emit = defineEmits<{ close: [] }>()

const auth = useAuthStore()
const apiTokens = useApiTokenStore()

const _tokenName = ref("")

function formatTime(epochSeconds: string): string {
  return new Date(Number(epochSeconds) * 1000).toLocaleString()
}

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
    _tokenName.value = ""
  }
}

function revokeToken(id: string): void {
  const token = auth.accessToken
  if (token) {
    void apiTokens.revoke(token, id)
  }
}

const _copied = ref(false)
const _copyFailed = ref(false)
let _copiedTimer: ReturnType<typeof setTimeout> | undefined

async function copyFreshToken(): Promise<void> {
  const fresh = apiTokens.freshToken
  if (fresh === undefined) {
    return
  }
  const result = await copyTextToClipboard(fresh)
  if (result.ok) {
    _copyFailed.value = false
    _copied.value = true
    if (_copiedTimer !== undefined) {
      clearTimeout(_copiedTimer)
    }
    // The confirmation reverts on its own: latched, it would keep
    // claiming a clipboard state the page can no longer know about.
    _copiedTimer = setTimeout(() => {
      _copied.value = false
    }, 2000)
  } else {
    _copied.value = false
    _copyFailed.value = true
  }
}

// A newly created token starts with a clean copy state: feedback left
// over from a previous token would describe a string that is gone.
watch(
  () => apiTokens.freshToken,
  () => {
    _copied.value = false
    _copyFailed.value = false
  },
)

onUnmounted(() => {
  if (_copiedTimer !== undefined) {
    clearTimeout(_copiedTimer)
  }
})
</script>

<template>
  <section
    class="fixed inset-0 z-50 overflow-y-auto bg-app p-3"
    data-testid="mcp-view"
    aria-label="MCP access"
  >
    <div class="mx-auto flex w-full max-w-[1400px] flex-col gap-3">
      <header class="flex min-h-11 items-center gap-2">
        <PhPlugsConnected :size="20" aria-hidden="true" class="text-accent" />
        <h2 class="text-base font-semibold">MCP access</h2>
        <span class="text-xs text-muted">API tokens for the DaChart MCP server</span>
        <span class="flex-1" />
        <AppButton
          :icon="PhX"
          tooltip="Close MCP access"
          testid="mcp-close"
          @click="emit('close')"
        />
      </header>
      <p v-if="apiTokens.error" class="text-sm text-danger" role="alert">{{ apiTokens.error }}</p>
      <section
        class="flex w-full max-w-xl flex-col gap-2 rounded-md border border-border bg-surface p-3"
        data-testid="api-token-section"
        aria-label="MCP access tokens"
      >
        <h3 class="flex items-center gap-1.5 text-[13px] font-semibold">
          <PhKey :size="16" aria-hidden="true" /> API tokens
        </h3>
        <p class="text-[11px] text-muted">
          A token gives an MCP client full access to DaChart through the MCP server: pushing results
          and plots, saving scripts, managing layouts and indicators, adding drawings and watchlist
          entries, and opening charts. The token is shown once, at creation; only its hash is
          stored.
        </p>
        <div
          v-if="apiTokens.freshToken"
          class="flex flex-col gap-1 rounded-md border border-accent bg-surface-muted p-2"
          data-testid="api-token-fresh"
        >
          <span class="text-[11px] font-semibold">Copy this token now -- it is not stored:</span>
          <code class="numeric text-[11px] break-all select-all">{{ apiTokens.freshToken }}</code>
          <div class="flex flex-wrap items-center gap-2">
            <AppButton
              :icon="_copied ? PhCheck : PhCopy"
              :label="_copied ? 'Copied' : 'Copy'"
              testid="api-token-copy"
              @click="copyFreshToken"
            />
            <AppButton
              :icon="PhX"
              label="Dismiss"
              testid="api-token-dismiss"
              @click="apiTokens.dismissFreshToken()"
            />
          </div>
          <p
            v-if="_copyFailed"
            class="text-[11px] text-danger"
            role="alert"
            data-testid="api-token-copy-failed"
          >
            Copying failed -- select the token text above and copy it manually.
          </p>
        </div>
        <label class="flex flex-col gap-1 text-[13px]">
          <span class="text-muted">Token name</span>
          <input
            v-model="_tokenName"
            type="text"
            maxlength="60"
            class="rounded-md border border-border bg-surface-muted px-2 py-1.5 text-[13px] text-fg outline-none focus:border-accent"
            data-testid="api-token-name"
            aria-label="Token name"
            placeholder="e.g. Research VM"
            @keyup.enter="createToken"
          />
        </label>
        <AppButton
          :icon="PhKey"
          label="Create token"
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
              <span class="block truncate text-[13px]">{{ entry.name }}</span>
              <span class="block truncate text-[11px] text-muted">
                created {{ formatTime(entry.createdAt) }}
                <template v-if="entry.lastUsedAt">
                  · last used {{ formatTime(entry.lastUsedAt) }}
                </template>
                <template v-if="entry.revokedAt"> · revoked</template>
              </span>
            </span>
            <AppButton
              v-if="!entry.revokedAt"
              :icon="PhTrash"
              tooltip="Revoke token"
              variant="danger"
              :testid="`api-token-revoke-${entry.id}`"
              @click="revokeToken(entry.id)"
            />
          </li>
        </ul>
      </section>
    </div>
  </section>
</template>
