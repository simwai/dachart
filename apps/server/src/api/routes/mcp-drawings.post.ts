import { err, ok } from "super-result"

import { type DrawingsResponse } from "@dachart/shared/drawings-response.js"
import { MAX_DRAWINGS_PER_LAYOUT } from "@dachart/shared/drawing.js"
import { addDrawingRequestSchema } from "@dachart/shared/results.js"
import { type AddDrawingRequest } from "@dachart/shared/add-drawing-request.js"
import { HttpProblem } from "../../http-problem.js"
import { jsonResponse } from "../http-problem.js"
import { MAX_DRAWINGS_BODY_BYTES } from "../request-readers.js"
import { type RouteDefinition } from "../route-definition.js"
import { drawingsToWire } from "../wire-mappers.js"

export default {
  method: "post",
  path: "/api/v1/mcp/drawings",
  auth: "caller",
  bodyLimit: MAX_DRAWINGS_BODY_BYTES,
  handler: async (ctx, route) => {
    const callerResult = await route.caller()
    if (!callerResult.ok) {
      return callerResult
    }
    const caller = callerResult.value
    const { userId } = caller
    const bodyResult = await route.jsonBody()
    if (!bodyResult.ok) {
      return bodyResult
    }
    const body = bodyResult.value
    const parsed = addDrawingRequestSchema.safeParse(body)
    if (!parsed.success) {
      return err(
        new HttpProblem(400, "Invalid Drawing", "The drawing does not match the drawing contract."),
      )
    }
    const request: AddDrawingRequest = parsed.data
    const layoutId = Number(request.layoutId)
    if (!Number.isInteger(layoutId) || layoutId < 1) {
      return err(new HttpProblem(400, "Invalid Layout Id", "layoutId must be the id of a layout."))
    }
    const current = await ctx.deps.drawingService.get(userId, layoutId)
    if (!current.ok) {
      return current
    }
    if (current.value.drawings.some((drawing) => drawing.id === request.drawing.id)) {
      return err(new HttpProblem(409, "Drawing Exists", "A drawing with this id already exists."))
    }
    if (current.value.drawings.length >= MAX_DRAWINGS_PER_LAYOUT) {
      return err(
        new HttpProblem(
          409,
          "Drawing Limit Reached",
          "The layout already holds the maximum number of drawings.",
        ),
      )
    }
    const replaced = await ctx.deps.drawingService.replace(userId, layoutId, {
      drawings: [...current.value.drawings, request.drawing],
    })
    if (!replaced.ok) {
      return replaced
    }
    const bodyResponse: DrawingsResponse = drawingsToWire(replaced.value)
    return ok(jsonResponse(201, bodyResponse))
  },
} satisfies RouteDefinition
