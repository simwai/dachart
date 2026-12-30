import { type HttpProblem } from "../http-problem.js"
import { type RouteContext } from "./route-context.js"
import { type RouteRequest } from "./route-request.js"
import { type Result } from "super-result"

export type RouteAuth = "public" | "user" | "caller"

export interface RouteDefinition {
  readonly method: "get" | "post" | "put" | "patch" | "delete"
  readonly path: string
  /** Which facade guard the handler uses. Declared as data so the route
   * inventory shows a route's requirement at a glance; the registrar
   * deliberately does not run it (see register-routes.ts). */
  readonly auth: RouteAuth
  readonly bodyLimit?: number
  readonly handler: (
    ctx: RouteContext,
    route: RouteRequest,
  ) => Promise<Result<Response, HttpProblem>> | Result<Response, HttpProblem>
}
