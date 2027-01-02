import { err, ok } from 'super-result'
import { type Result } from 'super-result'
import {
  passwordResetConfirmSchema,
  passwordResetRequestSchema,
} from '@dachart/shared/api-types.js'
import { validateEmail } from '../../auth/auth-service.js'
import { HttpProblem } from '../../http/http-problem.js'
import { readRefreshCookie, withClearedRefreshCookie, withRefreshCookie } from '../auth-guards.js'
import { jsonResponse, problemResponse } from '../http-problem.js'
import {
  MAX_BODY_BYTES,
  readAuthRequest,
  readUpdateAccountSettingsRequest,
} from '../request-readers.js'
import { type RouteContext } from '../route-context.interface.js'
import { type RouteRequest } from '../route-request.interface.js'
import { Get } from '../routing/get.js'
import { Patch } from '../routing/patch.js'
import { Post } from '../routing/post.js'
import { authToWire, shareBaseUrl, userToWire } from '../wire-mappers.js'

export class AuthController {
  @Post('/api/v1/auth/login', { auth: 'public' })
  async loginPost(ctx: RouteContext, route: RouteRequest): Promise<Result<Response, HttpProblem>> {
    const bodyResult = await route.jsonBody()
    if (!bodyResult.ok) {
      return bodyResult
    }
    const body = bodyResult.value
    const credentialsResult = readAuthRequest(body)
    if (!credentialsResult.ok) {
      return credentialsResult
    }
    const credentials = credentialsResult.value
    const result = await ctx.deps.authService.login(credentials.email, credentials.password)
    if (!result.ok) {
      return result
    }
    return ok(
      withRefreshCookie(
        jsonResponse(200, authToWire(result.value.auth)),
        result.value.refreshToken,
      ),
    )
  }

  @Post('/api/v1/auth/logout', { auth: 'public' })
  async logoutPost(ctx: RouteContext, route: RouteRequest): Promise<Result<Response, HttpProblem>> {
    const refreshToken = readRefreshCookie(route.context)
    if (refreshToken !== undefined) {
      await ctx.deps.authService.revokeSession(refreshToken)
    }
    return ok(withClearedRefreshCookie(new Response(null, { status: 204 })))
  }

  @Get('/api/v1/auth/me', { auth: 'user' })
  async meGet(ctx: RouteContext, route: RouteRequest): Promise<Result<Response, HttpProblem>> {
    const userIdResult = await route.userId()
    if (!userIdResult.ok) {
      return userIdResult
    }
    const userId = userIdResult.value
    const result = await ctx.deps.authService.me(userId)
    if (!result.ok) {
      return result
    }
    return ok(jsonResponse(200, userToWire(result.value)))
  }

  /**
   * The account-settings write path (the read is meGet above, whose
   * user view carries the same fields). Turning the Community Best
   * opt-out ON also withdraws every title the account currently
   * holds: an account that does not share must not keep being
   * served as a champion.
   */
  @Patch('/api/v1/auth/me', { auth: 'user', bodyLimit: MAX_BODY_BYTES })
  async mePatch(ctx: RouteContext, route: RouteRequest): Promise<Result<Response, HttpProblem>> {
    const userIdResult = await route.userId()
    if (!userIdResult.ok) {
      return userIdResult
    }
    const userId = userIdResult.value
    const bodyResult = await route.jsonBody()
    if (!bodyResult.ok) {
      return bodyResult
    }
    const requestResult = readUpdateAccountSettingsRequest(bodyResult.value)
    if (!requestResult.ok) {
      return requestResult
    }
    const result = await ctx.deps.authService.setCommunityBestOptOut(
      userId,
      requestResult.value.communityBestOptOut,
    )
    if (!result.ok) {
      return result
    }
    if (requestResult.value.communityBestOptOut) {
      await ctx.deps.communityBestService.withdrawForUser(userId)
    }
    return ok(jsonResponse(200, userToWire(result.value)))
  }

  @Post('/api/v1/auth/password-reset/confirm', { auth: 'public' })
  async passwordResetConfirmPost(
    ctx: RouteContext,
    route: RouteRequest,
  ): Promise<Result<Response, HttpProblem>> {
    const bodyResult = await route.jsonBody()
    if (!bodyResult.ok) {
      return bodyResult
    }
    const body = bodyResult.value
    const parsed = passwordResetConfirmSchema.safeParse(body)
    if (!parsed.success) {
      return err(
        new HttpProblem(400, 'Invalid Body', 'Expected a JSON object with a token and a password.'),
      )
    }
    const result = await ctx.deps.passwordResetService.confirmReset(
      parsed.data.token,
      parsed.data.password,
    )
    if (!result.ok) {
      return result
    }
    return ok(jsonResponse(200, { reset: true }))
  }

  // The answer is the same whether the email has an account, the
  // address is malformed, or the rate limit has quietly stopped the
  // work: anything else would turn this endpoint into an account
  // oracle. Only a body that is not even the right shape is a 400.
  @Post('/api/v1/auth/password-reset/request', { auth: 'public' })
  async passwordResetRequestPost(
    ctx: RouteContext,
    route: RouteRequest,
  ): Promise<Result<Response, HttpProblem>> {
    const c = route.context
    const bodyResult = await route.jsonBody()
    if (!bodyResult.ok) {
      return bodyResult
    }
    const body = bodyResult.value
    const parsed = passwordResetRequestSchema.safeParse(body)
    if (!parsed.success) {
      return err(new HttpProblem(400, 'Invalid Body', 'Expected a JSON object with an email.'))
    }
    const nowSeconds = Math.floor(Date.now() / 1000)
    if (
      ctx.limiters.passwordResetPerIp.allow(route.clientKey(), nowSeconds) &&
      validateEmail(parsed.data.email) === undefined
    ) {
      await ctx.deps.passwordResetService.requestReset(parsed.data.email, shareBaseUrl(ctx.deps, c))
    }
    return ok(jsonResponse(202, { accepted: true }))
  }

  @Post('/api/v1/auth/refresh', { auth: 'public' })
  async refreshPost(
    ctx: RouteContext,
    route: RouteRequest,
  ): Promise<Result<Response, HttpProblem>> {
    const c = route.context
    const refreshToken = readRefreshCookie(c)
    if (refreshToken === undefined) {
      return ok(
        withClearedRefreshCookie(
          problemResponse(
            c,
            new HttpProblem(
              401,
              'Invalid Refresh Token',
              'The refresh session is not valid.',
            ).toProblem(c.req.path),
          ),
        ),
      )
    }
    const result = await ctx.deps.authService.refreshSession(refreshToken)
    if (!result.ok) {
      // A rejected cookie is dead weight; clearing it stops the client
      // from retrying the same token on every boot.
      return ok(withClearedRefreshCookie(problemResponse(c, result.error.toProblem(c.req.path))))
    }
    return ok(
      withRefreshCookie(
        jsonResponse(200, authToWire(result.value.auth)),
        result.value.refreshToken,
      ),
    )
  }

  @Post('/api/v1/auth/register', { auth: 'public' })
  async registerPost(
    ctx: RouteContext,
    route: RouteRequest,
  ): Promise<Result<Response, HttpProblem>> {
    const bodyResult = await route.jsonBody()
    if (!bodyResult.ok) {
      return bodyResult
    }
    const body = bodyResult.value
    const credentialsResult = readAuthRequest(body)
    if (!credentialsResult.ok) {
      return credentialsResult
    }
    const credentials = credentialsResult.value
    const result = await ctx.deps.authService.register(credentials.email, credentials.password)
    if (!result.ok) {
      return result
    }
    return ok(
      withRefreshCookie(
        jsonResponse(201, authToWire(result.value.auth)),
        result.value.refreshToken,
      ),
    )
  }
}
