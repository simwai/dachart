// The plaintext token is held only in this store's one-shot field after
// creation: it is never persisted, and navigating away drops it, which
// matches the server contract that it is shown exactly once.
import { defineStore } from "pinia"
import { computed, ref } from "vue"
import { z } from "zod"

import { apiTokenViewSchema, createApiTokenResponseSchema } from "@dachart/shared/results.js"
import { type ApiTokenView } from "@dachart/shared/api-token-view.js"
import { deleteJson, getJson, postJson } from "../api/http-client"

const tokenListSchema = z.array(apiTokenViewSchema)

export const useApiTokenStore = defineStore("apiTokens", () => {
  const _tokens = ref<readonly ApiTokenView[]>([])
  const _freshToken = ref<string | undefined>(undefined)
  const _error = ref<string | undefined>(undefined)

  const tokens = computed(() => _tokens.value)
  const freshToken = computed(() => _freshToken.value)
  const error = computed(() => _error.value)

  async function load(token: string): Promise<void> {
    const result = await getJson("/api/v1/api-tokens", tokenListSchema, token)
    if (!result.ok) {
      _error.value = result.error.message
      return
    }
    _error.value = undefined
    _tokens.value = result.value
  }

  async function create(token: string, name: string): Promise<void> {
    const result = await postJson(
      "/api/v1/api-tokens",
      { name },
      createApiTokenResponseSchema,
      token,
    )
    if (!result.ok) {
      _error.value = result.error.message
      return
    }
    _error.value = undefined
    _freshToken.value = result.value.token
    const created = result.value
    const view: ApiTokenView = {
      id: created.id,
      name: created.name,
      createdAt: created.createdAt,
      lastUsedAt: created.lastUsedAt,
      revokedAt: created.revokedAt,
    }
    _tokens.value = [view, ..._tokens.value]
  }

  async function revoke(token: string, tokenId: string): Promise<void> {
    const result = await deleteJson(`/api/v1/api-tokens/${tokenId}`, token)
    if (!result.ok) {
      _error.value = result.error.message
      return
    }
    _tokens.value = _tokens.value.map((entry) =>
      entry.id === tokenId ? { ...entry, revokedAt: String(Math.floor(Date.now() / 1000)) } : entry,
    )
  }

  function dismissFreshToken(): void {
    _freshToken.value = undefined
  }

  return { tokens, freshToken, error, load, create, revoke, dismissFreshToken }
})
