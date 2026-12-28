import { createPinia, setActivePinia } from "pinia"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { useLayoutStore } from "../src/web/stores/layout-store.js"

describe("layout store updatePane", () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it("treats a patch with the pane's current values as no change", () => {
    const store = useLayoutStore()
    const before = store.panes
    store.updatePane(0, { chartType: "candles" })
    store.updatePane(0, { timeframe: "1m" })
    store.updatePane(0, { symbolId: "BTCUSDT", source: "bybit" })
    expect(store.panes).toBe(before)
    expect(store.saveState).toBe("idle")
  })

  it("treats a scale patch that resolves to the current settings as no change", () => {
    const store = useLayoutStore()
    const before = store.panes
    // The pane stores no scale yet, so "regular" is the resolved
    // mode: selecting it in the axis menu must not emit a new pane.
    store.updatePane(0, { scale: { mode: "regular" } })
    expect(store.panes).toBe(before)
    store.updatePane(0, { scale: { mode: "percentage" } })
    const changed = store.panes
    expect(changed).not.toBe(before)
    store.updatePane(0, { scale: { mode: "percentage" } })
    expect(store.panes).toBe(changed)
  })

  it("emits a fresh pane and schedules a save for a real change", () => {
    const store = useLayoutStore()
    const before = store.panes
    store.updatePane(0, { timeframe: "4h" })
    expect(store.panes).not.toBe(before)
    expect(store.panes[0]?.timeframe).toBe("4h")
    expect(store.saveState).toBe("saving")
  })

  it("keeps a stock pane's forced timeframe a no-op as well", () => {
    const store = useLayoutStore()
    const before = store.panes
    // Pane 1 is the default layout's stock pane: its timeframe is
    // forced to 1d, so asking for any other lands on the current
    // value and must not emit either.
    store.updatePane(1, { timeframe: "4h" })
    expect(store.panes).toBe(before)
    expect(store.panes[1]?.timeframe).toBe("1d")
  })

  it("ignores re-activating the layout already on screen", async () => {
    vi.stubGlobal(
      "fetch",
      async () =>
        new Response(
          JSON.stringify({
            data: [
              {
                id: "layout-1",
                name: "Default",
                state: {
                  panes: [
                    {
                      symbolId: "BTCUSDT",
                      source: "bybit",
                      timeframe: "1h",
                      chartType: "candles",
                    },
                  ],
                },
                createdAt: "2026-01-01T00:00:00.000Z",
                updatedAt: "2026-01-01T00:00:00.000Z",
              },
            ],
            nextCursor: null,
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
    )
    const store = useLayoutStore()
    await store.load("token")
    expect(store.activeId).toBe("layout-1")
    const before = store.panes
    store.activate("layout-1")
    expect(store.panes).toBe(before)
  })
})
