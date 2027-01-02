import { readRouteMetadata } from './route-metadata.js'
import { type RouteTableEntry } from './route-table-entry.interface.js'
import { type ControllerClass } from './controller-class.type.js'

// Reads the route table off the controller prototypes. Scanning imports
// the controller classes but instantiates none of them: instantiation
// waits for the first request (see mount-routes.ts).
export function scanControllers(classes: readonly ControllerClass[]): readonly RouteTableEntry[] {
  const entries: RouteTableEntry[] = []
  for (const controllerClass of classes) {
    for (const metadata of readRouteMetadata(controllerClass.prototype as object)) {
      entries.push({ metadata, controllerClass })
    }
  }
  return entries
}
