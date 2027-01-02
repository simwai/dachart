import { createRouteDecorator } from './create-route-decorator.js'
import { type RouteOptions } from './route-options.interface.js'

export function Delete(path: string, options: RouteOptions): MethodDecorator {
  return createRouteDecorator('delete', path, options)
}
