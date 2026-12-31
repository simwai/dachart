// Polls for an open-chart intent left by an MCP client and hands each
// new one to the caller exactly once: the intent is consumed on the
// server when it is applied, so a reload never re-opens a stale chart.
import { onMounted, onUnmounted } from "vue"
import { z } from "zod"

import { pendingViewViewSchema } from "@dachart/shared/results.js"
import { type PendingViewView } from "@dachart/shared/pending-view-view.js"
import { getJson, postJson } from "../api/http-client"

const POLL_INTERVAL_MS = 4_000
const consumeResponseSchema = z.object({ consumed: z.boolean() })

export function usePendingView(
  token: () => string | undefined,
  onOpen: (view: PendingViewView) => void,
): void {
  let _timer: ReturnType<typeof setInterval> | undefined
  let _checking = false

  async function check(): Promise<void> {
    const accessToken = token()
    if (accessToken === undefined || _checking) {
      return
    }
    _checking = true
    const result = await getJson(
      "/api/v1/pending-view",
      pendingViewViewSchema.nullable(),
      accessToken,
    )
    _checking = false
    if (!result.ok || result.value === null) {
      return
    }
    const view = result.value
    onOpen(view)
    await postJson(
      "/api/v1/pending-view/consume",
      { id: view.id },
      consumeResponseSchema,
      accessToken,
    )
    // A failed consume is not fatal: the same intent may be applied
    // again on the next poll, which is a no-op chart switch.
  }

  onMounted(() => {
    void check()
    _timer = setInterval(() => {
      void check()
    }, POLL_INTERVAL_MS)
  })

  onUnmounted(() => {
    if (_timer !== undefined) {
      clearInterval(_timer)
      _timer = undefined
    }
  })
}
