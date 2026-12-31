import { defineStore } from "pinia"
import { computed, ref } from "vue"

import {
  feedbackListResponseSchema,
  feedbackViewSchema,
  type FeedbackCategory,
} from "@dachart/shared/api-types.js"
import { type FeedbackView } from "@dachart/shared/feedback-view.js"
import { getJson, postJson } from "../api/http-client"
import { i18n } from "../i18n"
import { useAuthStore } from "./auth-store"

export const useFeedbackStore = defineStore("feedback", () => {
  const _busy = ref(false)
  const _error = ref<string | undefined>(undefined)
  const _inbox = ref<readonly FeedbackView[]>([])
  const _inboxCursor = ref<string | null>(null)
  const _inboxError = ref<string | undefined>(undefined)
  const _inboxBusy = ref(false)

  const busy = computed(() => _busy.value)
  const error = computed(() => _error.value)
  const inbox = computed(() => _inbox.value)
  const inboxHasMore = computed(() => _inboxCursor.value !== null)
  const inboxError = computed(() => _inboxError.value)
  const inboxBusy = computed(() => _inboxBusy.value)

  /**
   * Sends one submission. Signed-in, the access token rides along and
   * the server ties the entry to the account; signed-out, only the
   * optional typed address is sent.
   */
  async function submit(
    category: FeedbackCategory,
    message: string,
    email?: string,
  ): Promise<boolean> {
    _busy.value = true
    _error.value = undefined
    const auth = useAuthStore()
    const token = auth.accessToken
    const result = await postJson(
      "/api/v1/feedback",
      token === undefined ? { category, message, email } : { category, message },
      feedbackViewSchema,
      token,
    )
    _busy.value = false
    if (!result.ok) {
      _error.value = result.error.message
      return false
    }
    return true
  }

  async function _loadInboxPage(cursor: string | undefined): Promise<void> {
    const auth = useAuthStore()
    const token = auth.accessToken
    if (token === undefined) {
      _inboxError.value = i18n.global.t("feedback.inbox.signInRequired")
      return
    }
    _inboxBusy.value = true
    _inboxError.value = undefined
    const query = cursor === undefined ? "" : `?cursor=${encodeURIComponent(cursor)}`
    const result = await getJson(`/api/v1/feedback${query}`, feedbackListResponseSchema, token)
    _inboxBusy.value = false
    if (!result.ok) {
      _inboxError.value = result.error.message
      return
    }
    _inbox.value =
      cursor === undefined ? result.value.data : [..._inbox.value, ...result.value.data]
    _inboxCursor.value = result.value.nextCursor
  }

  function loadInbox(): Promise<void> {
    return _loadInboxPage(undefined)
  }

  function loadMoreInbox(): Promise<void> {
    const cursor = _inboxCursor.value
    return cursor === null ? Promise.resolve() : _loadInboxPage(cursor)
  }

  return {
    busy,
    error,
    inbox,
    inboxHasMore,
    inboxError,
    inboxBusy,
    submit,
    loadInbox,
    loadMoreInbox,
  }
})
