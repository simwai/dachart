import { describe, expect, it } from "vitest"

import {
  MAX_PINE_FILE_BYTES,
  isPineFileName,
  normalisePineSource,
  openedPineFile,
  pineTitleFromFileName,
  readPineFile,
} from "../apps/web/src/pine/open-file.js"
import { nextCopyName } from "../apps/web/src/stores/pine-store.js"

const SOURCE = '//@version=5\nindicator("Opened")\nplot(close)\n'

describe("isPineFileName", () => {
  it("accepts .pine and .txt in any case", () => {
    expect(isPineFileName("study.pine")).toBe(true)
    expect(isPineFileName("STUDY.PINE")).toBe(true)
    expect(isPineFileName("notes.txt")).toBe(true)
  })

  it("rejects other extensions", () => {
    expect(isPineFileName("study.js")).toBe(false)
    expect(isPineFileName("study")).toBe(false)
    expect(isPineFileName("study.pine.bak")).toBe(false)
  })
})

describe("pineTitleFromFileName", () => {
  it("strips the extension", () => {
    expect(pineTitleFromFileName("ema-cross.pine")).toBe("ema-cross")
    expect(pineTitleFromFileName("ema-cross.txt")).toBe("ema-cross")
  })

  it("keeps inner dots and falls back for an empty stem", () => {
    expect(pineTitleFromFileName("my.study.v2.pine")).toBe("my.study.v2")
    expect(pineTitleFromFileName(".pine")).toBe("Untitled script")
  })

  it("caps the title at the script name limit", () => {
    expect(pineTitleFromFileName(`${"a".repeat(80)}.pine`)).toHaveLength(60)
  })
})

describe("normalisePineSource", () => {
  it("converts CRLF and lone CR to LF and strips a BOM", () => {
    expect(normalisePineSource("\uFEFFa\r\nb\rc\n")).toBe("a\nb\nc\n")
  })

  it("leaves LF source unchanged", () => {
    expect(normalisePineSource(SOURCE)).toBe(SOURCE)
  })
})

describe("openedPineFile", () => {
  it("opens a file with its title and source intact", () => {
    const opened = openedPineFile("opened.pine", SOURCE)
    expect(opened.ok).toBe(true)
    if (opened.ok) {
      expect(opened.value).toEqual({ title: "opened", source: SOURCE })
    }
  })

  it("normalises a CRLF file on load", () => {
    const opened = openedPineFile("opened.pine", SOURCE.replace(/\n/g, "\r\n"))
    expect(opened.ok).toBe(true)
    if (opened.ok) {
      expect(opened.value.source).toBe(SOURCE)
    }
  })

  it("rejects a binary-looking file and an empty file", () => {
    expect(openedPineFile("opened.pine", "a\0b").ok).toBe(false)
    expect(openedPineFile("opened.pine", "  \n").ok).toBe(false)
    expect(openedPineFile("opened.png", SOURCE).ok).toBe(false)
  })
})

describe("readPineFile", () => {
  it("reads a real File as UTF-8 text", async () => {
    const opened = await readPineFile(new File([SOURCE], "from-disk.pine", { type: "text/plain" }))
    expect(opened.ok).toBe(true)
    if (opened.ok) {
      expect(opened.value).toEqual({ title: "from-disk", source: SOURCE })
    }
  })

  it("rejects a file over the size limit before reading it", async () => {
    const big = new File(["x".repeat(MAX_PINE_FILE_BYTES + 1)], "big.pine")
    const opened = await readPineFile(big)
    expect(opened.ok).toBe(false)
    if (!opened.ok) {
      expect(opened.error.message).toContain("512 KB")
    }
  })
})

describe("nextCopyName", () => {
  it("appends copy and increments on clashes", () => {
    expect(nextCopyName([], "EMA Study")).toBe("EMA Study copy")
    expect(nextCopyName(["EMA Study copy"], "EMA Study")).toBe("EMA Study copy 2")
    expect(nextCopyName(["EMA Study copy", "EMA Study copy 2"], "EMA Study")).toBe(
      "EMA Study copy 3",
    )
  })

  it("never exceeds the script name limit", () => {
    const base = "a".repeat(60)
    expect(nextCopyName([`${"a".repeat(55)} copy`], base).length).toBeLessThanOrEqual(60)
  })
})
