import { createRouteDecorator } from './create-route-decorator.js'
import { type RouteOptions } from './route-options.interface.js'

export function Put(path: string, options: RouteOptions): MethodDecorator {
  return createRouteDecorator('put', path, options)
}
