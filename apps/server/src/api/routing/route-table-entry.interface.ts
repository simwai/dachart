import { type RouteMetadata } from './route-metadata.interface.js'
import { type ControllerClass } from './controller-class.type.js'

/** One row of the scanned route table: the metadata a decorator
 * recorded, plus the controller class that owns the handler. The class
 * is only instantiated when the first request for one of its routes
 * arrives (see mount-routes.ts). */
export interface RouteTableEntry {
  readonly metadata: RouteMetadata
  readonly controllerClass: ControllerClass
}
