import { type ScriptCatalogueEntry } from './script-catalogue-entry.interface.js'
import { type ScriptCatalogueCategory } from './script-catalogue.js'

export interface ScriptCatalogueGroup {
  readonly category: ScriptCatalogueCategory
  readonly entries: readonly ScriptCatalogueEntry[]
}
