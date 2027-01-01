import { err, ok } from 'super-result'
import { type Result } from 'super-result'
import { type AddDrawingRequest } from '@dachart/shared/add-drawing-request.interface.js'
import { addWatchlistItemRequestSchema } from '@dachart/shared/api-types.js'
import { MAX_DRAWINGS_PER_LAYOUT } from '@dachart/shared/drawing.js'
import { type DrawingsResponse } from '@dachart/shared/drawings-response.interface.js'
import { type McpLayoutDetailView } from '@dachart/shared/mcp-layout-detail-view.interface.js'
import { type McpLayoutSummaryView } from '@dachart/shared/mcp-layout-summary-view.interface.js'
import { type PendingViewView } from '@dachart/shared/pending-view-view.interface.js'
import {
  addDrawingRequestSchema,
  addIndicatorRequestSchema,
  createMcpLayoutRequestSchema,
  openChartRequestSchema,
  removeIndicatorRequestSchema,
  setPaneSymbolRequestSchema,
} from '@dachart/shared/results.js'
import { HttpProblem } from '../../http/http-problem.js'
import { jsonResponse, notFoundProblem } from '../http-problem.js'
import {
  MAX_DRAWINGS_BODY_BYTES,
  MAX_SCRIPT_BODY_BYTES,
  readSaveScriptRequest,
} from '../request-readers.js'
import { type RouteContext } from '../route-context.interface.js'
import { type RouteRequest } from '../route-request.interface.js'
import { Delete } from '../routing/delete.js'
import { Get } from '../routing/get.js'
import { Post } from '../routing/post.js'
import { drawingsToWire, pageToWire, scriptToWire, watchlistItemToWire } from '../wire-mappers.js'

export class McpController {
  @Post('/api/v1/mcp/drawings', { auth: 'caller', bodyLimit: MAX_DRAWINGS_BODY_BYTES })
  async drawingsPost(
    ctx: RouteContext,
    route: RouteRequest,
  ): Promise<Result<Response, HttpProblem>> {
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
        new HttpProblem(400, 'Invalid Drawing', 'The drawing does not match the drawing contract.'),
      )
    }
    const request: AddDrawingRequest = parsed.data
    const layoutId = Number(request.layoutId)
    if (!Number.isInteger(layoutId) || layoutId < 1) {
      return err(new HttpProblem(400, 'Invalid Layout Id', 'layoutId must be the id of a layout.'))
    }
    const current = await ctx.deps.drawingService.get(userId, layoutId)
    if (!current.ok) {
      return current
    }
    if (current.value.drawings.some((drawing) => drawing.id === request.drawing.id)) {
      return err(new HttpProblem(409, 'Drawing Exists', 'A drawing with this id already exists.'))
    }
    if (current.value.drawings.length >= MAX_DRAWINGS_PER_LAYOUT) {
      return err(
        new HttpProblem(
          409,
          'Drawing Limit Reached',
          'The layout already holds the maximum number of drawings.',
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
  }

  @Get('/api/v1/mcp/layouts/:id', { auth: 'caller' })
  async layoutGet(ctx: RouteContext, route: RouteRequest): Promise<Result<Response, HttpProblem>> {
    const layoutId = route.pathId('id')
    if (layoutId === undefined) {
      return err(notFoundProblem(route.context))
    }
    const callerResult = await route.caller()
    if (!callerResult.ok) {
      return callerResult
    }
    const caller = callerResult.value
    const { userId } = caller
    const result = await ctx.deps.layoutManagementService.getLayout(userId, layoutId)
    if (!result.ok) {
      return result
    }
    const body: McpLayoutDetailView = result.value
    return ok(jsonResponse(200, body))
  }

  @Post('/api/v1/mcp/layout-pane-symbol', { auth: 'caller' })
  async layoutPaneSymbolPost(
    ctx: RouteContext,
    route: RouteRequest,
  ): Promise<Result<Response, HttpProblem>> {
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
    const parsed = setPaneSymbolRequestSchema.safeParse(body)
    if (!parsed.success) {
      return err(
        new HttpProblem(
          400,
          'Invalid Pane Request',
          'Expected layoutId, paneIndex and a valid symbolId, source and timeframe.',
        ),
      )
    }
    const result = await ctx.deps.layoutManagementService.setPaneSymbol(userId, parsed.data)
    if (!result.ok) {
      return result
    }
    const responseBody: McpLayoutDetailView = result.value
    return ok(jsonResponse(200, responseBody))
  }

  @Get('/api/v1/mcp/layouts', { auth: 'caller' })
  async layoutsGet(ctx: RouteContext, route: RouteRequest): Promise<Result<Response, HttpProblem>> {
    const callerResult = await route.caller()
    if (!callerResult.ok) {
      return callerResult
    }
    const caller = callerResult.value
    const { userId } = caller
    const pageResult = route.page()
    if (!pageResult.ok) {
      return pageResult
    }
    const page = pageResult.value
    const servicePage = await ctx.deps.layoutManagementService.listLayouts(userId, page)
    return ok(
      jsonResponse(
        200,
        pageToWire(servicePage, (item: McpLayoutSummaryView) => item),
      ),
    )
  }

  // Layout management: the MCP surface may create layouts and edit
  // their panes and studies, always through the layout persistence the
  // UI uses. Deleting a layout is not routed here at all — the only
  // DELETE /api/v1/layouts/:id is session-only.
  @Post('/api/v1/mcp/layouts', { auth: 'caller' })
  async layoutsPost(
    ctx: RouteContext,
    route: RouteRequest,
  ): Promise<Result<Response, HttpProblem>> {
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
    const parsed = createMcpLayoutRequestSchema.safeParse(body)
    if (!parsed.success) {
      return err(
        new HttpProblem(
          400,
          'Invalid Layout Request',
          'Expected a JSON object with a name and 1 to 4 panes (symbolId, source, timeframe, optional chartType).',
        ),
      )
    }
    const result = await ctx.deps.layoutManagementService.createLayout(userId, parsed.data)
    if (!result.ok) {
      return result
    }
    const responseBody: McpLayoutDetailView = result.value
    return ok(jsonResponse(201, responseBody))
  }

  @Post('/api/v1/mcp/layout-studies', { auth: 'caller' })
  async layoutStudiesPost(
    ctx: RouteContext,
    route: RouteRequest,
  ): Promise<Result<Response, HttpProblem>> {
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
    const parsed = addIndicatorRequestSchema.safeParse(body)
    if (!parsed.success) {
      return err(
        new HttpProblem(
          400,
          'Invalid Indicator Request',
          'Expected layoutId, paneIndex, exactly one of scriptId or scriptName, and optional input overrides.',
        ),
      )
    }
    const result = await ctx.deps.layoutManagementService.addIndicator(userId, parsed.data)
    if (!result.ok) {
      return result
    }
    const responseBody: McpLayoutDetailView = result.value
    return ok(jsonResponse(200, responseBody))
  }

  @Post('/api/v1/mcp/layout-studies/remove', { auth: 'caller' })
  async layoutStudiesRemovePost(
    ctx: RouteContext,
    route: RouteRequest,
  ): Promise<Result<Response, HttpProblem>> {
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
    const parsed = removeIndicatorRequestSchema.safeParse(body)
    if (!parsed.success) {
      return err(
        new HttpProblem(
          400,
          'Invalid Indicator Request',
          'Expected a JSON object with layoutId and studyId.',
        ),
      )
    }
    const result = await ctx.deps.layoutManagementService.removeIndicator(userId, parsed.data)
    if (!result.ok) {
      return result
    }
    const responseBody: McpLayoutDetailView = result.value
    return ok(jsonResponse(200, responseBody))
  }

  @Post('/api/v1/mcp/open-chart', { auth: 'caller' })
  async openChartPost(
    ctx: RouteContext,
    route: RouteRequest,
  ): Promise<Result<Response, HttpProblem>> {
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
    const parsed = openChartRequestSchema.safeParse(body)
    if (!parsed.success) {
      return err(
        new HttpProblem(
          400,
          'Invalid Chart Intent',
          'Expected a JSON object with a valid symbolId, source and timeframe.',
        ),
      )
    }
    const result = await ctx.deps.pendingViewService.set(userId, parsed.data)
    if (!result.ok) {
      return result
    }
    const responseBody: PendingViewView = result.value
    return ok(jsonResponse(201, responseBody))
  }

  // Script deletion is routed here, unlike result and layout deletion:
  // a library script is replaceable working material, and the library
  // never overwrites on save, so a dead entry could otherwise only be
  // cleaned up in the UI. Layouts referencing the script keep their own
  // stored study state; removing the library row does not cascade.
  @Delete('/api/v1/mcp/scripts/:id', { auth: 'caller' })
  async scriptDelete(
    ctx: RouteContext,
    route: RouteRequest,
  ): Promise<Result<Response, HttpProblem>> {
    const scriptId = route.pathId('id')
    if (scriptId === undefined) {
      return err(notFoundProblem(route.context))
    }
    const callerResult = await route.caller()
    if (!callerResult.ok) {
      return callerResult
    }
    const caller = callerResult.value
    const { userId } = caller
    const result = await ctx.deps.scriptService.remove(userId, scriptId)
    if (!result.ok) {
      return result
    }
    return ok(new Response(null, { status: 204 }))
  }

  @Post('/api/v1/mcp/scripts', { auth: 'caller', bodyLimit: MAX_SCRIPT_BODY_BYTES })
  async scriptsPost(
    ctx: RouteContext,
    route: RouteRequest,
  ): Promise<Result<Response, HttpProblem>> {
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
    const requestResult = readSaveScriptRequest(body)
    if (!requestResult.ok) {
      return requestResult
    }
    const request = requestResult.value
    const result = await ctx.deps.scriptService.create(userId, request.name, request.source)
    if (!result.ok) {
      return result
    }
    return ok(jsonResponse(201, scriptToWire(result.value)))
  }

  @Post('/api/v1/mcp/watchlist', { auth: 'caller' })
  async watchlistPost(
    ctx: RouteContext,
    route: RouteRequest,
  ): Promise<Result<Response, HttpProblem>> {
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
    const ref = addWatchlistItemRequestSchema.safeParse(body)
    if (!ref.success) {
      return err(
        new HttpProblem(
          400,
          'Invalid Body',
          'Expected a JSON object with a valid symbolId and source.',
        ),
      )
    }
    const result = await ctx.deps.watchlistService.add(userId, ref.data)
    if (!result.ok) {
      return result
    }
    return ok(jsonResponse(201, watchlistItemToWire(result.value)))
  }
}
