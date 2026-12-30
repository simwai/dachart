import type { DrawingsResponse } from "../../../shared/api-types.js"
import { MAX_DRAWINGS_PER_LAYOUT } from "../../../shared/drawing.js"
import { addDrawingRequestSchema, type AddDrawingRequest } from "../../../shared/results.js"
import { HttpProblem } from "../../errors.js"
import { jsonResponse, problemResponse } from "../http-problem.js"
import { MAX_DRAWINGS_BODY_BYTES } from "../request-readers.js"
import type { RouteDefinition } from "../route-context.js"
import { drawingsToWire } from "../wire-mappers.js"

export default {
  method: "post",
  path: "/api/v1/mcp/drawings",
  auth: "caller",
  bodyLimit: MAX_DRAWINGS_BODY_BYTES,
  handler: async (ctx, route) => {
    const { userId } = await route.caller()
    const parsed = addDrawingRequestSchema.safeParse(await route.jsonBody())
    if (!parsed.success) {
      throw new HttpProblem(
        400,
        "Invalid Drawing",
        "The drawing does not match the drawing contract.",
      )
    }
    const request: AddDrawingRequest = parsed.data
    const layoutId = Number(request.layoutId)
    if (!Number.isInteger(layoutId) || layoutId < 1) {
      throw new HttpProblem(400, "Invalid Layout Id", "layoutId must be the id of a layout.")
    }
    const current = await ctx.deps.drawingService.get(userId, layoutId)
    if (!current.ok) {
      return problemResponse(route.context, current.error.toProblem(route.context.req.path))
    }
    if (current.value.drawings.some((drawing) => drawing.id === request.drawing.id)) {
      throw new HttpProblem(409, "Drawing Exists", "A drawing with this id already exists.")
    }
    if (current.value.drawings.length >= MAX_DRAWINGS_PER_LAYOUT) {
      throw new HttpProblem(
        409,
        "Drawing Limit Reached",
        "The layout already holds the maximum number of drawings.",
      )
    }
    const replaced = await ctx.deps.drawingService.replace(userId, layoutId, {
      drawings: [...current.value.drawings, request.drawing],
    })
    if (!replaced.ok) {
      return problemResponse(route.context, replaced.error.toProblem(route.context.req.path))
    }
    const body: DrawingsResponse = drawingsToWire(replaced.value)
    return jsonResponse(201, body)
  },
} satisfies RouteDefinition
