import { err, ok } from 'super-result'
import { type Result } from 'super-result'
import { type AuthorProfileView } from '@dachart/shared/author-profile-view.interface.js'
import { type BoostToggleResponse } from '@dachart/shared/boost-toggle-response.interface.js'
import {
  createCommentRequestSchema,
  createReportRequestSchema,
  editPublicationRequestSchema,
  followSymbolRequestSchema,
  publishPublicationRequestSchema,
  updatePublicationRequestSchema,
} from '@dachart/shared/community.js'
import { type CommentListResponse } from '@dachart/shared/comment-list-response.type.js'
import { type PublicationFeedResponse } from '@dachart/shared/publication-feed-response.type.js'
import { type SymbolFollowListResponse } from '@dachart/shared/symbol-follow-list-response.type.js'
import { type CommunityReportView } from '@dachart/shared/community-report-view.interface.js'
import { type CommunitySearchResponse } from '@dachart/shared/community-search-response.interface.js'
import { type PublicationSummaryView } from '@dachart/shared/publication-summary-view.interface.js'
import { type PublicationView } from '@dachart/shared/publication-view.interface.js'
import { type SymbolFollowView } from '@dachart/shared/symbol-follow-view.interface.js'
import { HttpProblem } from '../../http/http-problem.js'
import { jsonResponse, notFoundProblem } from '../http-problem.js'
import { type RouteContext } from '../route-context.interface.js'
import { type RouteRequest } from '../route-request.interface.js'
import { Delete } from '../routing/delete.js'
import { Get } from '../routing/get.js'
import { Patch } from '../routing/patch.js'
import { Post } from '../routing/post.js'
import {
  authorProfileToWire,
  communityReportToWire,
  pageToWire,
  publicationCommentToWire,
  publicationSummaryToWire,
  publicationToWire,
  symbolFollowToWire,
} from '../wire-mappers.js'
import { type FeedSort } from '../../workspace/feed-sort.type.js'

// The community surface. Reading is public — the library is the
// shop window, and a guest who cannot read it will never become the
// author who publishes in it. Every write needs an account: boosts,
// comments, reports, follows and publishing are identity-bound by
// design (one account, one boost; a comment has an author).
export class CommunityController {
  @Post('/api/v1/community/publications', { auth: 'user', bodyLimit: 65_536 })
  async publishPost(
    ctx: RouteContext,
    route: RouteRequest,
  ): Promise<Result<Response, HttpProblem>> {
    const userIdResult = await route.userId()
    if (!userIdResult.ok) {
      return userIdResult
    }
    const bodyResult = await route.jsonBody()
    if (!bodyResult.ok) {
      return bodyResult
    }
    const parsed = publishPublicationRequestSchema.safeParse(bodyResult.value)
    if (!parsed.success) {
      return err(
        new HttpProblem(
          400,
          'Invalid Body',
          'Expected a scriptId, a title and description, a licence note, and up to five symbol tags.',
        ),
      )
    }
    const result = await ctx.deps.communityService.publish(userIdResult.value, {
      scriptId: Number(parsed.data.scriptId),
      title: parsed.data.title,
      description: parsed.data.description,
      symbols: parsed.data.symbols,
      licenceNote: parsed.data.licenceNote,
      originalAuthor: parsed.data.originalAuthor,
    })
    if (!result.ok) {
      return result
    }
    const body: PublicationView = publicationToWire(result.value, userIdResult.value)
    return ok(jsonResponse(201, body))
  }

  @Get('/api/v1/community/feed', { auth: 'public' })
  async feedGet(ctx: RouteContext, route: RouteRequest): Promise<Result<Response, HttpProblem>> {
    const callerResult = await route.optionalUserId()
    if (!callerResult.ok) {
      return callerResult
    }
    const callerId = callerResult.value
    const c = route.context
    const sortRaw = c.req.query('sort') ?? 'new'
    const sort: FeedSort = sortRaw === 'top' || sortRaw === 'trending' ? sortRaw : 'new'
    const scope = c.req.query('scope')
    let onlySymbols: readonly string[] | undefined
    if (scope === 'following') {
      if (callerId === undefined) {
        return err(
          new HttpProblem(401, 'Sign-In Required', 'The Following feed needs a signed-in caller.'),
        )
      }
      onlySymbols = await ctx.deps.communityService.followedSymbols(callerId)
    }
    const limitRaw = Number(c.req.query('limit') ?? '30')
    const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? Math.floor(limitRaw) : 30
    const summaries = await ctx.deps.communityService.feed(
      { sort, symbol: c.req.query('symbol'), onlySymbols, limit },
      callerId,
    )
    const body: PublicationFeedResponse = {
      data: summaries.map(publicationSummaryToWire),
      nextCursor: null,
    }
    return ok(jsonResponse(200, body))
  }

  @Get('/api/v1/community/picks', { auth: 'public' })
  async picksGet(ctx: RouteContext, route: RouteRequest): Promise<Result<Response, HttpProblem>> {
    const callerResult = await route.optionalUserId()
    if (!callerResult.ok) {
      return callerResult
    }
    const summaries = await ctx.deps.communityService.picks(callerResult.value)
    const body: readonly PublicationSummaryView[] = summaries.map(publicationSummaryToWire)
    return ok(jsonResponse(200, body))
  }

  @Get('/api/v1/community/publications/:id', { auth: 'public' })
  async publicationGet(
    ctx: RouteContext,
    route: RouteRequest,
  ): Promise<Result<Response, HttpProblem>> {
    const publicationId = route.pathId('id')
    if (publicationId === undefined) {
      return err(notFoundProblem(route.context))
    }
    const callerResult = await route.optionalUserId()
    if (!callerResult.ok) {
      return callerResult
    }
    const result = await ctx.deps.communityService.detail(publicationId, callerResult.value)
    if (!result.ok) {
      return result
    }
    const body: PublicationView = publicationToWire(result.value, callerResult.value)
    return ok(jsonResponse(200, body))
  }

  @Get('/api/v1/community/publications/by-script/:scriptId', { auth: 'user' })
  async publicationByScriptGet(
    ctx: RouteContext,
    route: RouteRequest,
  ): Promise<Result<Response, HttpProblem>> {
    const scriptId = route.pathId('scriptId')
    if (scriptId === undefined) {
      return err(notFoundProblem(route.context))
    }
    const userIdResult = await route.userId()
    if (!userIdResult.ok) {
      return userIdResult
    }
    const record = await ctx.deps.communityService.publicationForScript(
      userIdResult.value,
      scriptId,
    )
    if (record === undefined) {
      return err(
        new HttpProblem(404, 'Publication Not Found', 'This script has no publication yet.'),
      )
    }
    const body: PublicationView = publicationToWire(record, userIdResult.value)
    return ok(jsonResponse(200, body))
  }

  @Patch('/api/v1/community/publications/:id', { auth: 'user', bodyLimit: 65_536 })
  async publicationPatch(
    ctx: RouteContext,
    route: RouteRequest,
  ): Promise<Result<Response, HttpProblem>> {
    const publicationId = route.pathId('id')
    if (publicationId === undefined) {
      return err(notFoundProblem(route.context))
    }
    const userIdResult = await route.userId()
    if (!userIdResult.ok) {
      return userIdResult
    }
    const bodyResult = await route.jsonBody()
    if (!bodyResult.ok) {
      return bodyResult
    }
    const parsed = editPublicationRequestSchema.safeParse(bodyResult.value)
    if (!parsed.success) {
      return err(
        new HttpProblem(400, 'Invalid Body', 'Expected a title, a description and symbol tags.'),
      )
    }
    const result = await ctx.deps.communityService.edit(userIdResult.value, publicationId, {
      title: parsed.data.title,
      description: parsed.data.description,
      symbols: parsed.data.symbols,
    })
    if (!result.ok) {
      return result
    }
    const body: PublicationView = publicationToWire(result.value, userIdResult.value)
    return ok(jsonResponse(200, body))
  }

  @Post('/api/v1/community/publications/:id/updates', {
    auth: 'user',
    bodyLimit: 1_100_000,
  })
  async updatePost(ctx: RouteContext, route: RouteRequest): Promise<Result<Response, HttpProblem>> {
    const publicationId = route.pathId('id')
    if (publicationId === undefined) {
      return err(notFoundProblem(route.context))
    }
    const userIdResult = await route.userId()
    if (!userIdResult.ok) {
      return userIdResult
    }
    const bodyResult = await route.jsonBody()
    if (!bodyResult.ok) {
      return bodyResult
    }
    const parsed = updatePublicationRequestSchema.safeParse(bodyResult.value)
    if (!parsed.success) {
      return err(
        new HttpProblem(400, 'Invalid Body', 'Expected the new source and a release note.'),
      )
    }
    const result = await ctx.deps.communityService.update(userIdResult.value, publicationId, {
      source: parsed.data.source,
      releaseNote: parsed.data.releaseNote,
    })
    if (!result.ok) {
      return result
    }
    const body: PublicationView = publicationToWire(result.value, userIdResult.value)
    return ok(jsonResponse(200, body))
  }

  @Delete('/api/v1/community/publications/:id', { auth: 'user' })
  async publicationDelete(
    ctx: RouteContext,
    route: RouteRequest,
  ): Promise<Result<Response, HttpProblem>> {
    const publicationId = route.pathId('id')
    if (publicationId === undefined) {
      return err(notFoundProblem(route.context))
    }
    const userIdResult = await route.userId()
    if (!userIdResult.ok) {
      return userIdResult
    }
    const result = await ctx.deps.communityService.remove(userIdResult.value, publicationId)
    if (!result.ok) {
      return result
    }
    return ok(new Response(null, { status: 204 }))
  }

  @Post('/api/v1/community/publications/:id/boost', { auth: 'user' })
  async boostPost(ctx: RouteContext, route: RouteRequest): Promise<Result<Response, HttpProblem>> {
    const publicationId = route.pathId('id')
    if (publicationId === undefined) {
      return err(notFoundProblem(route.context))
    }
    const userIdResult = await route.userId()
    if (!userIdResult.ok) {
      return userIdResult
    }
    const result = await ctx.deps.communityService.toggleBoost(userIdResult.value, publicationId)
    if (!result.ok) {
      return result
    }
    const body: BoostToggleResponse = {
      publicationId: String(result.value.publicationId),
      boosts: result.value.boosts,
      boosted: result.value.boosted,
    }
    return ok(jsonResponse(200, body))
  }

  @Get('/api/v1/community/publications/:id/comments', { auth: 'public' })
  async commentsGet(
    ctx: RouteContext,
    route: RouteRequest,
  ): Promise<Result<Response, HttpProblem>> {
    const publicationId = route.pathId('id')
    if (publicationId === undefined) {
      return err(notFoundProblem(route.context))
    }
    const pageResult = route.page()
    if (!pageResult.ok) {
      return pageResult
    }
    const result = await ctx.deps.communityService.listComments(publicationId, pageResult.value)
    if (!result.ok) {
      return result
    }
    const body: CommentListResponse = pageToWire(result.value, publicationCommentToWire)
    return ok(jsonResponse(200, body))
  }

  @Post('/api/v1/community/publications/:id/comments', { auth: 'user', bodyLimit: 16_384 })
  async commentPost(
    ctx: RouteContext,
    route: RouteRequest,
  ): Promise<Result<Response, HttpProblem>> {
    const publicationId = route.pathId('id')
    if (publicationId === undefined) {
      return err(notFoundProblem(route.context))
    }
    const userIdResult = await route.userId()
    if (!userIdResult.ok) {
      return userIdResult
    }
    const bodyResult = await route.jsonBody()
    if (!bodyResult.ok) {
      return bodyResult
    }
    const parsed = createCommentRequestSchema.safeParse(bodyResult.value)
    if (!parsed.success) {
      return err(new HttpProblem(400, 'Invalid Body', 'Expected a comment body.'))
    }
    const result = await ctx.deps.communityService.addComment(
      userIdResult.value,
      publicationId,
      parsed.data.body,
    )
    if (!result.ok) {
      return result
    }
    return ok(jsonResponse(201, publicationCommentToWire(result.value)))
  }

  @Post('/api/v1/community/publications/:id/reports', { auth: 'user', bodyLimit: 4096 })
  async reportPost(ctx: RouteContext, route: RouteRequest): Promise<Result<Response, HttpProblem>> {
    const publicationId = route.pathId('id')
    if (publicationId === undefined) {
      return err(notFoundProblem(route.context))
    }
    const userIdResult = await route.userId()
    if (!userIdResult.ok) {
      return userIdResult
    }
    const bodyResult = await route.jsonBody()
    if (!bodyResult.ok) {
      return bodyResult
    }
    const parsed = createReportRequestSchema.safeParse(bodyResult.value)
    if (!parsed.success) {
      return err(new HttpProblem(400, 'Invalid Body', 'Expected a report reason.'))
    }
    const result = await ctx.deps.communityService.report(
      userIdResult.value,
      publicationId,
      parsed.data.reason,
    )
    if (!result.ok) {
      return result
    }
    return ok(jsonResponse(200, {}))
  }

  @Get('/api/v1/community/reports', { auth: 'user' })
  async reportsGet(ctx: RouteContext, route: RouteRequest): Promise<Result<Response, HttpProblem>> {
    const userIdResult = await route.userId()
    if (!userIdResult.ok) {
      return userIdResult
    }
    const result = await ctx.deps.communityService.listReports(userIdResult.value)
    if (!result.ok) {
      return result
    }
    const body: readonly CommunityReportView[] = result.value.map(communityReportToWire)
    return ok(jsonResponse(200, body))
  }

  @Post('/api/v1/community/publications/:id/hide', { auth: 'user' })
  async hidePost(ctx: RouteContext, route: RouteRequest): Promise<Result<Response, HttpProblem>> {
    return this._setHidden(ctx, route, true)
  }

  @Post('/api/v1/community/publications/:id/unhide', { auth: 'user' })
  async unhidePost(ctx: RouteContext, route: RouteRequest): Promise<Result<Response, HttpProblem>> {
    return this._setHidden(ctx, route, false)
  }

  @Get('/api/v1/community/authors/:id', { auth: 'public' })
  async authorGet(ctx: RouteContext, route: RouteRequest): Promise<Result<Response, HttpProblem>> {
    const authorId = route.pathId('id')
    if (authorId === undefined) {
      return err(notFoundProblem(route.context))
    }
    const callerResult = await route.optionalUserId()
    if (!callerResult.ok) {
      return callerResult
    }
    const result = await ctx.deps.communityService.profile(authorId, callerResult.value)
    if (!result.ok) {
      return result
    }
    const profile: AuthorProfileView = authorProfileToWire(result.value.profile)
    const body = {
      profile,
      scripts: result.value.scripts.map(publicationSummaryToWire),
    }
    return ok(jsonResponse(200, body))
  }

  @Get('/api/v1/community/search', { auth: 'public' })
  async searchGet(ctx: RouteContext, route: RouteRequest): Promise<Result<Response, HttpProblem>> {
    const callerResult = await route.optionalUserId()
    if (!callerResult.ok) {
      return callerResult
    }
    const query = route.context.req.query('q') ?? ''
    const result = await ctx.deps.communityService.search(query, callerResult.value)
    if (!result.ok) {
      return result
    }
    const body: CommunitySearchResponse = {
      publications: result.value.publications.map(publicationSummaryToWire),
      authors: result.value.authors.map(authorProfileToWire),
    }
    return ok(jsonResponse(200, body))
  }

  @Get('/api/v1/community/sitemap.xml', { auth: 'public' })
  async sitemapGet(ctx: RouteContext, route: RouteRequest): Promise<Result<Response, HttpProblem>> {
    void route
    const entries = await ctx.deps.communityService.sitemapEntries()
    const host = route.context.req.header('host') ?? 'dachart.investomatico.com'
    const proto = route.context.req.header('x-forwarded-proto') ?? 'https'
    const base = `${proto}://${host}/app/library`
    const urls: string[] = [`<url><loc>${base}</loc></url>`, `<url><loc>${base}/rules</loc></url>`]
    for (const publication of entries.publications) {
      const lastmod = new Date(Number(publication.updatedAt) * 1000).toISOString().slice(0, 10)
      urls.push(
        `<url><loc>${base}/script/${publication.id}</loc><lastmod>${lastmod}</lastmod></url>`,
      )
    }
    for (const authorId of entries.authors) {
      urls.push(`<url><loc>${base}/author/${authorId}</loc></url>`)
    }
    const xml =
      `<?xml version="1.0" encoding="UTF-8"?>\n` +
      `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`
    return ok(new Response(xml, { status: 200, headers: { 'content-type': 'application/xml' } }))
  }

  @Get('/api/v1/community/follows', { auth: 'user' })
  async followsGet(ctx: RouteContext, route: RouteRequest): Promise<Result<Response, HttpProblem>> {
    const userIdResult = await route.userId()
    if (!userIdResult.ok) {
      return userIdResult
    }
    const follows = await ctx.deps.communityService.listFollows(userIdResult.value)
    const body: SymbolFollowListResponse = {
      data: follows.map(symbolFollowToWire),
      nextCursor: null,
    }
    return ok(jsonResponse(200, body))
  }

  @Post('/api/v1/community/follows', { auth: 'user', bodyLimit: 4096 })
  async followPost(ctx: RouteContext, route: RouteRequest): Promise<Result<Response, HttpProblem>> {
    const userIdResult = await route.userId()
    if (!userIdResult.ok) {
      return userIdResult
    }
    const bodyResult = await route.jsonBody()
    if (!bodyResult.ok) {
      return bodyResult
    }
    const parsed = followSymbolRequestSchema.safeParse(bodyResult.value)
    if (!parsed.success) {
      return err(new HttpProblem(400, 'Invalid Body', 'Expected a symbolId.'))
    }
    const result = await ctx.deps.communityService.follow(userIdResult.value, parsed.data.symbolId)
    if (!result.ok) {
      return result
    }
    const body: SymbolFollowView = symbolFollowToWire(result.value)
    return ok(jsonResponse(201, body))
  }

  @Delete('/api/v1/community/follows/:id', { auth: 'user' })
  async followDelete(
    ctx: RouteContext,
    route: RouteRequest,
  ): Promise<Result<Response, HttpProblem>> {
    const followId = route.pathId('id')
    if (followId === undefined) {
      return err(notFoundProblem(route.context))
    }
    const userIdResult = await route.userId()
    if (!userIdResult.ok) {
      return userIdResult
    }
    const result = await ctx.deps.communityService.unfollow(userIdResult.value, followId)
    if (!result.ok) {
      return result
    }
    return ok(new Response(null, { status: 204 }))
  }

  private async _setHidden(
    ctx: RouteContext,
    route: RouteRequest,
    hidden: boolean,
  ): Promise<Result<Response, HttpProblem>> {
    const publicationId = route.pathId('id')
    if (publicationId === undefined) {
      return err(notFoundProblem(route.context))
    }
    const userIdResult = await route.userId()
    if (!userIdResult.ok) {
      return userIdResult
    }
    const result = await ctx.deps.communityService.setHidden(
      userIdResult.value,
      publicationId,
      hidden,
    )
    if (!result.ok) {
      return result
    }
    return ok(jsonResponse(200, {}))
  }
}
