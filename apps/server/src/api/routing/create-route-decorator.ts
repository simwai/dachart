import { defineRouteMetadata } from './route-metadata.js'
import { type RouteMethod } from './route-method.type.js'
import { type RouteOptions } from './route-options.interface.js'

// One factory behind the five method decorators: the decorator only
// records metadata (method, path, guard, body limit, handler name) on
// the controller prototype; mounting and invocation live in
// mount-routes.ts, so defining a route never runs handler code.
export function createRouteDecorator(
  method: RouteMethod,
  path: string,
  options: RouteOptions,
): MethodDecorator {
  return (target, propertyKey) => {
    const handlerName = String(propertyKey)
    defineRouteMetadata(target, {
      method,
      path,
      auth: options.auth,
      handlerName,
      ...(options.bodyLimit === undefined ? {} : { bodyLimit: options.bodyLimit }),
    })
  }
}
