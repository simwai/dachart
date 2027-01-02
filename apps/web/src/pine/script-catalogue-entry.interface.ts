import { type PackRecommendation } from './pack-recommendation.interface.js'
import { type PackRiskNote } from './pack-risk-note.type.js'
import { type ScriptCatalogueCategory } from './script-catalogue-category.type.js'
import { type ScriptKind } from './script-kind'

export interface ScriptCatalogueEntry {
  readonly key: string
  readonly category: ScriptCatalogueCategory
  /** The name the study carries on the chart: the script's own name, unedited. */
  readonly name: string
  /** The row's headline. For pack ports this is the shipped name minus
   * its trailing author bracket, which the row shows separately. */
  readonly title: string
  readonly author?: string | undefined
  readonly kind?: ScriptKind | undefined
  readonly source: string
  /** Set for the user's saved scripts only, so an applied study stays
   * linked to its library entry (the editor resolves it through this id). */
  readonly scriptId?: string | undefined
  readonly recommendation?: PackRecommendation | undefined
  /** Free-pack entries only: the entry's honest risk label, shown in
   * the row so the risk behaviour is visible before the script runs. */
  readonly riskNote?: PackRiskNote | undefined
  /** Community entries only: the publication behind the row, whose
   * detail carries the source (the feed ships summaries without it). */
  readonly publicationId?: string | undefined
  /** Community entries only: the publication's derived boost count. */
  readonly boosts?: number | undefined
}
