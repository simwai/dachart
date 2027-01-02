import { createRouteDecorator } from './create-route-decorator.js'
import { type RouteOptions } from './route-options.interface.js'

export function Get(path: string, options: RouteOptions): MethodDecorator {
  return createRouteDecorator('get', path, options)
}
