import { defineStore } from "pinia"
import { computed, ref } from "vue"

import {
  publishShareSnapshotResponseSchema,
  shareLinkListResponseSchema,
  shareLinkViewSchema,
  type PublishShareSnapshotRequest,
} from "@dachart/shared/share.js"
import { type ShareLinkView } from "@dachart/shared/share-link-view.js"
import { ANALYTICS_EVENT, trackAnalyticsEvent } from "../analytics"
import { deleteJson, getJson, postJson, putJson } from "../api/http-client"
import { buildShareSnapshot } from "../pine/share-snapshot"
import { useLayoutStore } from "./layout-store"
import { usePineStore } from "./pine-store"

export const useShareStore = defineStore("share", () => {
  const _links = ref<readonly ShareLinkView[]>([])
  const _busy = ref(false)
  const _error = ref<string | undefined>(undefined)
  const _createdUrl = ref<string | undefined>(undefined)

  const links = computed(() => _links.value)
  const busy = computed(() => _busy.value)
  const error = computed(() => _error.value)
  const createdUrl = computed(() => _createdUrl.value)

  async function loadLinks(token: string, layoutId: string): Promise<void> {
    const result = await getJson(
      `/api/v1/layouts/${encodeURIComponent(layoutId)}/shares`,
      shareLinkListResponseSchema,
      token,
    )
    if (result.ok) {
      _links.value = result.value.data
      _error.value = undefined
    } else {
      _error.value = result.error.message
    }
  }

  /**
   * Publish first, then mint the link: a link that goes out before
   * its snapshot exists would show a chart with study names and no
   * outputs, so the order is part of the feature, not a detail.
   */
  async function createLink(token: string, layoutId: string): Promise<string | undefined> {
    const layout = useLayoutStore()
    const pine = usePineStore()
    _busy.value = true
    _error.value = undefined
    const snapshot: PublishShareSnapshotRequest = buildShareSnapshot(
      layout.panes,
      (paneIndex, instanceId) => pine.appliedInstance(paneIndex, instanceId),
    )
    const published = await putJson(
      `/api/v1/layouts/${encodeURIComponent(layoutId)}/share-snapshot`,
      snapshot,
      publishShareSnapshotResponseSchema,
      token,
    )
    if (!published.ok) {
      _busy.value = false
      _error.value = published.error.message
      return undefined
    }
    const created = await postJson(
      `/api/v1/layouts/${encodeURIComponent(layoutId)}/shares`,
      {},
      shareLinkViewSchema,
      token,
    )
    _busy.value = false
    if (!created.ok) {
      _error.value = created.error.message
      return undefined
    }
    _createdUrl.value = created.value.url ?? undefined
    // Counted only once the link exists server-side: a failed publish
    // mints nothing a visitor could share, so it is not a share.
    trackAnalyticsEvent(ANALYTICS_EVENT.shareCreated)
    await loadLinks(token, layoutId)
    return _createdUrl.value
  }

  async function revokeLink(token: string, layoutId: string, shareId: string): Promise<void> {
    const result = await deleteJson(
      `/api/v1/layouts/${encodeURIComponent(layoutId)}/shares/${encodeURIComponent(shareId)}`,
      token,
    )
    if (!result.ok) {
      _error.value = result.error.message
      return
    }
    await loadLinks(token, layoutId)
  }

  function clearCreatedUrl(): void {
    _createdUrl.value = undefined
  }

  return { links, busy, error, createdUrl, loadLinks, createLink, revokeLink, clearCreatedUrl }
})
