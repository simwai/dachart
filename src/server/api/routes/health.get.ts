import { jsonResponse } from "../http-problem.js"
import type { RouteDefinition } from "../route-context.js"

export default {
  method: "get",
  path: "/api/v1/health",
  auth: "public",
  handler: () => jsonResponse(200, { status: "ok" }),
} satisfies RouteDefinition
