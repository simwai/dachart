import { ok } from "super-result"

import { type RoadmapResponse } from "../../../shared/roadmap-response.js"
import { jsonResponse } from "../http-problem.js"
import { type RouteDefinition } from "../route-definition.js"

// The roadmap is public by design: the landing page renders it for
// signed-out visitors, and voting needs no account — the browser's
// random voter id plus the per-IP limiter keep it to one vote per
// feature per browser without turning a vote into a signup.
export default {
  method: "get",
  path: "/api/v1/roadmap",
  auth: "public",
  handler: async (ctx) => {
    const body: RoadmapResponse = { features: await ctx.deps.roadmapService.listFeatures() }
    return ok(jsonResponse(200, body))
  },
} satisfies RouteDefinition
