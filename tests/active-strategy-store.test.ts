import { createPinia, setActivePinia } from "pinia"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { activeStrategyStorageKey } from "../apps/web/src/pine/active-strategy.js"
import { panelSelectionStorageKey } from "../apps/web/src/pine/bottom-panel-sections.js"
import { useActiveStrategyStore } from "../apps/web/src/stores/active-strategy-store.js"

class FakeStorage {
  private _map = new Map<string, string>()

  getItem(key: string): string | null {
    return this._map.get(key) ?? null
  }

  setItem(key: string, value: string): void {
    this._map.set(key, value)
  }

  removeItem(key: string): void {
    this._map.delete(key)
  }

  clear(): void {
    this._map.clear()
  }
}

const storage = new FakeStorage()

beforeEach(() => {
  storage.clear()
  vi.stubGlobal("localStorage", storage)
  setActivePinia(createPinia())
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe("active strategy store", () => {
  it("starts without a pick and remembers a set pick per layout", () => {
    const store = useActiveStrategyStore()
    expect(store.pickFor("layout-1")).toBeUndefined()
    store.setPick("layout-1", "0:inst-a")
    expect(store.pickFor("layout-1")).toBe("0:inst-a")
    expect(store.pickFor("layout-2")).toBeUndefined()
  })

  it("persists the pick under the layout's own record and reloads it", () => {
    const store = useActiveStrategyStore()
    store.setPick("layout-1", "1:inst-b")
    expect(storage.getItem(activeStrategyStorageKey("layout-1"))).toBe('{"strategyKey":"1:inst-b"}')
    setActivePinia(createPinia())
    expect(useActiveStrategyStore().pickFor("layout-1")).toBe("1:inst-b")
  })

  it("clears the persisted record when the pick is cleared", () => {
    const store = useActiveStrategyStore()
    store.setPick("layout-1", "0:inst-a")
    store.setPick("layout-1", undefined)
    expect(store.pickFor("layout-1")).toBeUndefined()
    expect(storage.getItem(activeStrategyStorageKey("layout-1"))).toBeNull()
  })

  it("adopts the strategy key of a legacy panel selection record", () => {
    storage.setItem(
      panelSelectionStorageKey("layout-9"),
      JSON.stringify({ sectionKey: "tester", strategyKey: "0:legacy" }),
    )
    const store = useActiveStrategyStore()
    expect(store.pickFor("layout-9")).toBe("0:legacy")
  })

  it("prefers its own record over the legacy one", () => {
    storage.setItem(
      panelSelectionStorageKey("layout-9"),
      JSON.stringify({ strategyKey: "0:legacy" }),
    )
    storage.setItem(activeStrategyStorageKey("layout-9"), '{"strategyKey":"0:current"}')
    const store = useActiveStrategyStore()
    expect(store.pickFor("layout-9")).toBe("0:current")
  })

  it("keeps the pick of an unsaved layout in memory only", () => {
    const store = useActiveStrategyStore()
    store.setPick(undefined, "0:draft")
    expect(store.pickFor(undefined)).toBe("0:draft")
    setActivePinia(createPinia())
    expect(useActiveStrategyStore().pickFor(undefined)).toBeUndefined()
  })
})
