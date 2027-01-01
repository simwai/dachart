import { createRouteDecorator } from './create-route-decorator.js'
import { type RouteOptions } from './route-options.interface.js'

export function Post(path: string, options: RouteOptions): MethodDecorator {
  return createRouteDecorator('post', path, options)
}
