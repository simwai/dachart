import { ok } from "super-result"

import { jsonResponse } from "../http-problem.js"
import { type RouteDefinition } from "../route-definition.js"

export default {
  method: "get",
  path: "/api/v1/health",
  auth: "public",
  handler: () => ok(jsonResponse(200, { status: "ok" })),
} satisfies RouteDefinition
