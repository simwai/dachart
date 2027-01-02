import { ok } from 'super-result'
import { type Result } from 'super-result'
import { type HttpProblem } from '../../http/http-problem.js'
import { jsonResponse } from '../http-problem.js'
import { Get } from '../routing/get.js'

export class HealthController {
  @Get('/api/v1/health', { auth: 'public' })
  healthGet(): Result<Response, HttpProblem> {
    return ok(jsonResponse(200, { status: 'ok' }))
  }
}
