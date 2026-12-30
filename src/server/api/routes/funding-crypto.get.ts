import { err, ok } from "super-result"

import { type FundingHistoryResponse } from "../../../shared/funding-history-response.js"
import { HttpProblem } from "../../http-problem.js"
import { jsonResponse } from "../http-problem.js"
import { readCryptoSource, readFundingRange, readSymbolId } from "../request-readers.js"
import { type RouteDefinition } from "../route-definition.js"

export default {
  method: "get",
  path: "/api/v1/funding/crypto",
  auth: "public",
  handler: async (ctx, route) => {
    const c = route.context
    const guestResult = await route.optionalUserId()
    if (!guestResult.ok) {
      return guestResult
    }
    const symbolIdResult = readSymbolId(c)
    if (!symbolIdResult.ok) {
      return symbolIdResult
    }
    const symbolId = symbolIdResult.value
    const rangeResult = readFundingRange(c)
    if (!rangeResult.ok) {
      return rangeResult
    }
    const { sinceMs, untilMs } = rangeResult.value
    const sourceResult = readCryptoSource(c)
    if (!sourceResult.ok) {
      return sourceResult
    }
    const source = sourceResult.value
    const result = await ctx.deps.fundingStore.history(symbolId, sinceMs, untilMs, source)
    if (!result.ok) {
      return err(
        new HttpProblem(502, "Upstream Unavailable", "The funding data source did not answer."),
      )
    }
    const body: FundingHistoryResponse = { symbolId, points: result.value }
    return ok(jsonResponse(200, body))
  },
} satisfies RouteDefinition
