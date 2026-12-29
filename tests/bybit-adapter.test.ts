import { describe, expect, it } from "vitest"

import { toUnifiedSymbol } from "../src/server/data/bybit-adapter.js"

describe("toUnifiedSymbol", () => {
  it("maps USDT ids to the USDT-margined perpetual", () => {
    expect(toUnifiedSymbol("BTCUSDT")).toBe("BTC/USDT:USDT")
    expect(toUnifiedSymbol("ETHUSDT")).toBe("ETH/USDT:USDT")
  })

  it("maps USDC ids to the USDC-margined perpetual", () => {
    // The bare id is not a CCXT market; without this mapping the
    // pair cannot be fetched at all.
    expect(toUnifiedSymbol("BTCUSDC")).toBe("BTC/USDC:USDC")
  })

  it("passes other ids through unchanged", () => {
    expect(toUnifiedSymbol("BTCUSD")).toBe("BTCUSD")
  })
})
