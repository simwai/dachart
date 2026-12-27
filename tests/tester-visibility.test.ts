import { createPinia, setActivePinia } from "pinia"
import { beforeEach, describe, expect, it } from "vitest"

import {
  hiddenStrategyKeys,
  isStrategyKeyHidden,
  type TesterVisibilitySelection,
} from "../src/web/pine/tester-visibility.js"
import { useTesterSelectionStore } from "../src/web/stores/tester-selection-store.js"

describe("hiddenStrategyKeys", () => {
  it("hides every governed strategy but the picked one when two or more exist", () => {
    const selection: TesterVisibilitySelection = {
      strategyKeys: ["0:strat-a", "0:strat-b", "1:strat-c"],
      activeStrategyKey: "0:strat-b",
    }
    expect(hiddenStrategyKeys(selection)).toEqual(new Set(["0:strat-a", "1:strat-c"]))
    expect(isStrategyKeyHidden(selection, "0:strat-a")).toBe(true)
    expect(isStrategyKeyHidden(selection, "0:strat-b")).toBe(false)
  })

  it("shows the first strategy and hides the rest when nothing was ever picked", () => {
    const selection: TesterVisibilitySelection = {
      strategyKeys: ["0:strat-a", "0:strat-b"],
      activeStrategyKey: undefined,
    }
    expect(hiddenStrategyKeys(selection)).toEqual(new Set(["0:strat-b"]))
  })

  it("falls back to the first remaining strategy when the picked one is removed", () => {
    const selection: TesterVisibilitySelection = {
      strategyKeys: ["0:strat-a", "0:strat-b"],
      activeStrategyKey: "1:strat-gone",
    }
    expect(hiddenStrategyKeys(selection)).toEqual(new Set(["0:strat-b"]))
  })

  it("hides nothing with a single strategy, so a lone strategy always renders", () => {
    const selection: TesterVisibilitySelection = {
      strategyKeys: ["0:only"],
      activeStrategyKey: "0:only",
    }
    expect(hiddenStrategyKeys(selection)).toEqual(new Set())
  })

  it("hides nothing when the layout carries no strategy at all", () => {
    expect(hiddenStrategyKeys({ strategyKeys: [], activeStrategyKey: undefined })).toEqual(
      new Set(),
    )
  })

  it("never hides a key outside the governed set, so indicators stay visible", () => {
    const selection: TesterVisibilitySelection = {
      strategyKeys: ["0:strat-a", "0:strat-b"],
      activeStrategyKey: "0:strat-a",
    }
    expect(isStrategyKeyHidden(selection, "0:indicator-x")).toBe(false)
    expect(isStrategyKeyHidden(selection, "1:strat-b")).toBe(false)
  })
})

describe("tester selection store", () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  it("applies a layout's own selection: the picked strategy stays, the other hides", () => {
    const store = useTesterSelectionStore()
    store.publish("layout-1", ["0:strat-a", "0:strat-b"], "0:strat-b")
    expect(store.hiddenKeysFor("layout-1")).toEqual(new Set(["0:strat-a"]))
  })

  it("governs nothing on a different layout, so a layout switch starts unhidden", () => {
    const store = useTesterSelectionStore()
    store.publish("layout-1", ["0:strat-a", "0:strat-b"], "0:strat-b")
    expect(store.hiddenKeysFor("layout-2")).toEqual(new Set())
    expect(store.hiddenKeysFor(undefined)).toEqual(new Set())
  })

  it("follows the new layout's selection after it is published", () => {
    const store = useTesterSelectionStore()
    store.publish("layout-1", ["0:strat-a", "0:strat-b"], "0:strat-b")
    store.publish("layout-2", ["0:strat-a", "0:strat-b"], "0:strat-a")
    expect(store.hiddenKeysFor("layout-1")).toEqual(new Set())
    expect(store.hiddenKeysFor("layout-2")).toEqual(new Set(["0:strat-b"]))
  })

  it("tracks the unsaved layout (undefined id) as its own selection", () => {
    const store = useTesterSelectionStore()
    store.publish(undefined, ["0:strat-a", "0:strat-b"], undefined)
    expect(store.hiddenKeysFor(undefined)).toEqual(new Set(["0:strat-b"]))
    expect(store.hiddenKeysFor("layout-1")).toEqual(new Set())
  })

  it("governs nothing after clear, as when the panel unmounts", () => {
    const store = useTesterSelectionStore()
    store.publish("layout-1", ["0:strat-a", "0:strat-b"], "0:strat-b")
    store.clear()
    expect(store.hiddenKeysFor("layout-1")).toEqual(new Set())
  })
})
