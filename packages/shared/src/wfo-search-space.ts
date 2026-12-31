import { type PineInputValue } from "./pine.js"

import { type WfoCandidate } from "./wfo-candidate.js"

import {
  candidateExcluded,
  enumerateCandidates,
  type WfoDimension,
  type WfoExclusion,
} from "./wfo.js"

import { type WfoRng } from "./wfo-rng.js"

export interface WfoSearchSpace {
  readonly dimensions: readonly WfoDimension[]
  readonly baseInputs: Readonly<Record<string, PineInputValue>>
  readonly exclusions: readonly WfoExclusion[]
}

/** The identity of a candidate inside one space: its value indices.
 * Two proposals with the same key are the same measurement, so the
 * samplers dedupe on it instead of spending budget twice. */
export function searchCandidateKey(candidate: WfoCandidate): string {
  return candidate.tuple.join(",")
}

/**
 * The space's combination count, computed only up to `cap`: the
 * exhaustive-fallback decision needs "does it fit the budget", not
 * an exact count of a space nobody will enumerate.
 */
export function searchSpaceSize(space: WfoSearchSpace, cap: number): number {
  let size = 1
  for (const dimension of space.dimensions) {
    size *= Math.max(1, dimension.values.length)
    if (size > cap) {
      return size
    }
  }
  return size
}

export function enumerateSearchCandidates(space: WfoSearchSpace): WfoCandidate[] {
  return enumerateCandidates(space.dimensions, space.baseInputs, (varied) =>
    candidateExcluded(space.exclusions, varied),
  )
}

/**
 * Encode a candidate as a point for the surrogate. Numeric
 * dimensions normalise to [0, 1] — in log space where the space
 * machinery already steps them geometrically (fibonacci lists), so
 * the surrogate's notion of distance matches how the values were
 * generated; categorical dimensions one-hot, because their values
 * have no order to interpolate.
 */
export function encodeSearchCandidate(
  space: WfoSearchSpace,
  candidate: WfoCandidate,
): readonly number[] {
  const point: number[] = []
  for (const [index, dimension] of space.dimensions.entries()) {
    const valueIndex = candidate.tuple[index] ?? 0
    if (dimension.kind === "categorical") {
      for (const [optionIndex] of dimension.values.entries()) {
        point.push(optionIndex === valueIndex ? 1 : 0)
      }
      continue
    }
    const values = dimension.values.filter((value): value is number => typeof value === "number")
    const value = dimension.values[valueIndex]
    if (values.length <= 1 || typeof value !== "number") {
      point.push(0)
      continue
    }
    const min = Math.min(...values)
    const max = Math.max(...values)
    if (dimension.stepMode === "fibonacci" && min > 0) {
      const span = Math.log(max) - Math.log(min)
      point.push(span > 0 ? (Math.log(value) - Math.log(min)) / span : 0)
      continue
    }
    point.push(max > min ? (value - min) / (max - min) : 0)
  }
  return point
}

/** The candidate holding each dimension's current (default) value,
 * when the space contains it: the defaults point is the one
 * candidate every search must measure, because "defaults beat
 * reselection" is undetectable without it. */
export function defaultsCandidate(space: WfoSearchSpace): WfoCandidate | undefined {
  const varied: Record<string, PineInputValue> = {}
  const tuple: number[] = []
  for (const dimension of space.dimensions) {
    const current = space.baseInputs[dimension.inputId]
    const index = dimension.values.findIndex((value) => value === current)
    if (index < 0) {
      return undefined
    }
    tuple.push(index)
    varied[dimension.inputId] = dimension.values[index] as PineInputValue
  }
  if (candidateExcluded(space.exclusions, varied)) {
    return undefined
  }
  return { varied, inputs: { ...space.baseInputs, ...varied }, tuple }
}

/**
 * One uniform draw from the space that is neither excluded by a
 * space rule nor already in `taken`. Undefined after bounded
 * retries — a nearly exhausted space is the caller's signal to
 * stop, not a reason to loop forever.
 */
export function randomSearchCandidate(
  space: WfoSearchSpace,
  rng: WfoRng,
  taken: ReadonlySet<string>,
): WfoCandidate | undefined {
  for (let attempt = 0; attempt < 500; attempt += 1) {
    const varied: Record<string, PineInputValue> = {}
    const tuple: number[] = []
    for (const dimension of space.dimensions) {
      const index = rng.nextInt(dimension.values.length)
      tuple.push(index)
      varied[dimension.inputId] = dimension.values[index] as PineInputValue
    }
    if (candidateExcluded(space.exclusions, varied)) {
      continue
    }
    const candidate: WfoCandidate = {
      varied,
      inputs: { ...space.baseInputs, ...varied },
      tuple,
    }
    if (taken.has(searchCandidateKey(candidate))) {
      continue
    }
    return candidate
  }
  return undefined
}
