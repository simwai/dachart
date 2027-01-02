import { createRouteDecorator } from './create-route-decorator.js'
import { type RouteOptions } from './route-options.interface.js'

export function Patch(path: string, options: RouteOptions): MethodDecorator {
  return createRouteDecorator('patch', path, options)
}
