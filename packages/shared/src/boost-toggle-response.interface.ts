/** The answer to a boost toggle: the publication's new count and
 * whether the caller now boosts it (a second toggle un-boosts). */
export interface BoostToggleResponse {
  readonly publicationId: string
  readonly boosts: number
  readonly boosted: boolean
}
