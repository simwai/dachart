import {
  WFO_DEFAULT_SEARCH_BUDGET,
  WFO_DEFAULT_SEARCH_SEED,
  type WfoConfig,
  type WfoPreset,
  type WfoSearch,
  type WfoValidation,
} from "./wfo.js"

export interface WfoAxes {
  readonly validation: WfoValidation
  readonly search: WfoSearch
  readonly budget: number
  readonly seed: number
  readonly preset: WfoPreset
}

/** The preset an axis pairing carries: the two named pairings are
 * the common cases, every other pairing is custom by definition. */
export function presetForAxes(validation: WfoValidation, search: WfoSearch): WfoPreset {
  if (search !== "bayesian") {
    return "custom"
  }
  return validation === "single-window" ? "quick" : "walk-forward-validation"
}

/** The axes a preset selects. Custom selects nothing — it is the
 * name for a pairing the user composed by hand. */
export function axesForPreset(
  preset: WfoPreset,
): { validation: WfoValidation; search: WfoSearch } | undefined {
  if (preset === "quick") {
    return { validation: "single-window", search: "bayesian" }
  }
  if (preset === "walk-forward-validation") {
    return { validation: "walk-forward", search: "bayesian" }
  }
  return undefined
}

/**
 * A config's axes with the pre-axes readings filled in: a stored
 * config without them ran expanding walk-forward over the full
 * grid, because that is all the panel could do when it was
 * written. Display and re-runs both go through here so the legacy
 * reading is stated once, in one place.
 */
export function resolveWfoAxes(config: WfoConfig): WfoAxes {
  const validation = config.validation ?? "walk-forward"
  const search = config.search ?? "grid"
  return {
    validation,
    search,
    budget: config.budget ?? WFO_DEFAULT_SEARCH_BUDGET,
    seed: config.seed ?? WFO_DEFAULT_SEARCH_SEED,
    preset: config.preset ?? presetForAxes(validation, search),
  }
}
