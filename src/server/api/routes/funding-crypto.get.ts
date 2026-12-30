import type { FundingHistoryResponse } from "../../../shared/api-types.js"
import { HttpProblem } from "../../errors.js"
import { jsonResponse } from "../http-problem.js"
import { readCryptoSource, readFundingRange, readSymbolId } from "../request-readers.js"
import type { RouteDefinition } from "../route-context.js"

export default {
  method: "get",
  path: "/api/v1/funding/crypto",
  auth: "public",
  handler: async (ctx, route) => {
    const c = route.context
    await route.optionalUserId()
    const symbolId = readSymbolId(c)
    const { sinceMs, untilMs } = readFundingRange(c)
    const source = readCryptoSource(c)
    const result = await ctx.deps.fundingStore.history(symbolId, sinceMs, untilMs, source)
    if (!result.ok) {
      throw new HttpProblem(502, "Upstream Unavailable", "The funding data source did not answer.")
    }
    const body: FundingHistoryResponse = { symbolId, points: result.value }
    return jsonResponse(200, body)
  },
} satisfies RouteDefinition
