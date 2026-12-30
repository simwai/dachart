import { describe, expect, it } from "vitest"

import {
  parseStreamClientMessage,
  parseStreamServerMessage,
  problemBodySchema,
} from "../packages/shared/src/api-types.js"
import { parseBreakpointMap } from "../apps/web/src/stores/pine-debug-store.js"

describe("parseStreamClientMessage", () => {
  it("accepts a subscribe message", () => {
    expect(
      parseStreamClientMessage({ type: "subscribe", symbolId: "BTCUSDT", timeframe: "1h" }),
    ).toEqual({ type: "subscribe", symbolId: "BTCUSDT", timeframe: "1h" })
  })

  it("accepts an unsubscribe message", () => {
    expect(
      parseStreamClientMessage({ type: "unsubscribe", symbolId: "ETHUSDT", timeframe: "15m" }),
    ).toEqual({ type: "unsubscribe", symbolId: "ETHUSDT", timeframe: "15m" })
  })

  it("rejects an unknown message type", () => {
    expect(
      parseStreamClientMessage({ type: "ping", symbolId: "BTCUSDT", timeframe: "1h" }),
    ).toBeUndefined()
  })

  it("rejects a message with a missing field", () => {
    expect(parseStreamClientMessage({ type: "subscribe", timeframe: "1h" })).toBeUndefined()
  })

  it("rejects non-object payloads", () => {
    expect(parseStreamClientMessage("subscribe")).toBeUndefined()
    expect(parseStreamClientMessage(null)).toBeUndefined()
    expect(parseStreamClientMessage(["subscribe"])).toBeUndefined()
  })
})

describe("parseStreamServerMessage", () => {
  const candle = {
    timeMs: 1_700_000_000_000,
    open: 100,
    high: 110,
    low: 95,
    close: 105,
    volume: 12.5,
    symbolId: "BTCUSDT",
    timeframe: "1h",
    source: "bybit",
  }

  it("accepts a candle message with the candle intact", () => {
    expect(parseStreamServerMessage({ type: "candle", candle })).toEqual({
      type: "candle",
      candle,
    })
  })

  it("accepts an error message", () => {
    expect(parseStreamServerMessage({ type: "error", detail: "stream closed" })).toEqual({
      type: "error",
      detail: "stream closed",
    })
  })

  it("rejects a candle message whose candle carries a wrongly typed field", () => {
    expect(
      parseStreamServerMessage({ type: "candle", candle: { ...candle, close: "105" } }),
    ).toBeUndefined()
  })

  it("rejects an unknown message type", () => {
    expect(parseStreamServerMessage({ type: "snapshot", candles: [] })).toBeUndefined()
  })
})

describe("problemBodySchema", () => {
  it("accepts a full problem body", () => {
    const body = {
      type: "about:blank",
      title: "Invalid Body",
      status: 400,
      detail: "Fields email and password must be strings.",
      instance: "/api/v1/auth/login",
    }
    expect(problemBodySchema.safeParse(body).success).toBe(true)
  })

  it("accepts a detail-only body and an empty body (every field is optional)", () => {
    expect(problemBodySchema.safeParse({ detail: "nope" }).success).toBe(true)
    expect(problemBodySchema.safeParse({}).success).toBe(true)
  })

  it("rejects a body whose status is not a number", () => {
    expect(problemBodySchema.safeParse({ status: "400" }).success).toBe(false)
  })

  it("rejects non-object payloads", () => {
    expect(problemBodySchema.safeParse("error").success).toBe(false)
    expect(problemBodySchema.safeParse(null).success).toBe(false)
  })
})

describe("parseBreakpointMap", () => {
  it("returns an empty map for absent storage", () => {
    expect(parseBreakpointMap(null)).toEqual({})
    expect(parseBreakpointMap("")).toEqual({})
  })

  it("parses a stored map unchanged", () => {
    expect(parseBreakpointMap('{"id:1":[3,1],"draft:Foo":[2]}')).toEqual({
      "id:1": [3, 1],
      "draft:Foo": [2],
    })
  })

  it("returns an empty map for corrupt JSON", () => {
    expect(parseBreakpointMap("{oops")).toEqual({})
  })

  it("returns an empty map when the root is not an object", () => {
    expect(parseBreakpointMap("[1,2]")).toEqual({})
    expect(parseBreakpointMap('"abc"')).toEqual({})
    expect(parseBreakpointMap("5")).toEqual({})
  })

  it("degrades a corrupt entry to an empty list instead of dropping the whole map", () => {
    expect(parseBreakpointMap('{"a":[1,2],"b":"junk"}')).toEqual({ a: [1, 2], b: [] })
    expect(parseBreakpointMap('{"a":5}')).toEqual({ a: [] })
  })

  it("degrades an entry holding a non-number to an empty list for that key", () => {
    expect(parseBreakpointMap('{"a":[1,"x",2]}')).toEqual({ a: [] })
  })
})
