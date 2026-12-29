import { describe, expect, it } from "vitest"

import {
  buildTesterPicker,
  savedTesterKey,
  scriptIdFromTesterKey,
} from "../src/web/pine/tester-picker.js"

describe("tester picker keys", () => {
  it("round-trips a script id through its tester key", () => {
    expect(savedTesterKey("27")).toBe("saved:27")
    expect(scriptIdFromTesterKey("saved:27")).toBe("27")
  })

  it("does not mistake a chart entry key for a saved pick", () => {
    expect(scriptIdFromTesterKey("0:legacy")).toBeUndefined()
    expect(scriptIdFromTesterKey("saved:")).toBe("")
  })
})

describe("buildTesterPicker", () => {
  it("lists chart strategies first, then the saved scripts", () => {
    const model = buildTesterPicker({
      chartTesters: [
        { key: "0:a", name: "ACE SR Break" },
        { key: "0:b", name: "QQE" },
      ],
      savedScripts: [
        { id: "21", name: "CDF Follow" },
        { id: "9", name: "VRS Follow" },
      ],
      standalone: undefined,
    })
    expect(model.chartOptions.map((option) => option.name)).toEqual(["ACE SR Break", "QQE"])
    expect(model.savedOptions.map((option) => option.name)).toEqual(["CDF Follow", "VRS Follow"])
    expect(model.savedOptions.map((option) => option.key)).toEqual(["saved:21", "saved:9"])
    expect(model.showPicker).toBe(true)
  })

  it("hides the picker for a lone chart strategy with nothing saved", () => {
    const model = buildTesterPicker({
      chartTesters: [{ key: "0:a", name: "ACE SR Break" }],
      savedScripts: [],
      standalone: undefined,
    })
    expect(model.showPicker).toBe(false)
  })

  it("shows the picker when only saved scripts exist", () => {
    const model = buildTesterPicker({
      chartTesters: [],
      savedScripts: [{ id: "21", name: "CDF Follow" }],
      standalone: undefined,
    })
    expect(model.showPicker).toBe(true)
    expect(model.chartOptions).toEqual([])
  })

  it("puts the active standalone run first among the saved options without duplicating it", () => {
    const model = buildTesterPicker({
      chartTesters: [{ key: "0:a", name: "ACE SR Break" }],
      savedScripts: [
        { id: "21", name: "CDF Follow (saved name)" },
        { id: "9", name: "VRS Follow" },
      ],
      standalone: { key: "saved:21", name: "CDF Follow" },
    })
    expect(model.savedOptions.map((option) => option.key)).toEqual(["saved:21", "saved:9"])
    expect(model.savedOptions[0]?.name).toBe("CDF Follow")
    expect(model.showPicker).toBe(true)
  })
})
