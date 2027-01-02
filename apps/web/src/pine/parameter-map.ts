import { type PineInputValue } from '@dachart/shared/pine.js'
import { type WfoDimension } from '@dachart/shared/wfo.js'
import { type WfoPersistedTrial } from '@dachart/shared/wfo-persisted-trial.interface.js'

// Pure model for the parameter map: no DOM, no Vue, so the
// aggregation rules (best per cell, never an average; untested
// pairs stay empty) are unit-testable on their own.

export type ParameterMapBin = {
  readonly label: string
  readonly values: readonly PineInputValue[]
}

export type ParameterMapCell = {
  readonly xIndex: number
  readonly yIndex: number
  readonly best: WfoPersistedTrial | null
  readonly count: number
}

export type ParameterMapModel = {
  readonly xBins: readonly ParameterMapBin[]
  readonly yBins: readonly ParameterMapBin[]
  readonly cells: readonly ParameterMapCell[]
  readonly minScore: number | null
  readonly maxScore: number | null
  readonly best: WfoPersistedTrial | null
}

// A readable map caps the axis length; beyond it adjacent values
// share a bin and the cell keeps the best trial inside the bin.
export const PARAMETER_MAP_MAX_BINS = 32

export function defaultAxisPair(
  dimensions: readonly WfoDimension[],
): { xId: string; yId: string } | undefined {
  if (dimensions.length === 0) {
    return undefined
  }
  const sorted = [...dimensions].sort((a, b) => b.values.length - a.values.length)
  const x = sorted[0] as WfoDimension
  const y = sorted[1] ?? x
  return { xId: x.inputId, yId: y.inputId }
}

function binsFor(dimension: WfoDimension): ParameterMapBin[] {
  const values = dimension.values
  if (values.length <= PARAMETER_MAP_MAX_BINS) {
    return values.map((value) => ({ label: String(value), values: [value] }))
  }
  const bins: ParameterMapBin[] = []
  const size = Math.ceil(values.length / PARAMETER_MAP_MAX_BINS)
  for (let start = 0; start < values.length; start += size) {
    const slice = values.slice(start, start + size)
    const first = slice[0]
    const last = slice[slice.length - 1]
    bins.push({
      label: first === last ? String(first) : `${String(first)} – ${String(last)}`,
      values: slice,
    })
  }
  return bins
}

function binIndex(bins: readonly ParameterMapBin[], value: PineInputValue | undefined): number {
  if (value === undefined) {
    return -1
  }
  for (let i = 0; i < bins.length; i += 1) {
    if ((bins[i] as ParameterMapBin).values.includes(value)) {
      return i
    }
  }
  return -1
}

function scoreRank(trial: WfoPersistedTrial): number {
  return trial.score ?? Number.NEGATIVE_INFINITY
}

export function rankTrials(trials: readonly WfoPersistedTrial[]): readonly WfoPersistedTrial[] {
  return [...trials].sort((a, b) => scoreRank(b) - scoreRank(a))
}

export function buildParameterMap(
  trials: readonly WfoPersistedTrial[],
  dimensions: readonly WfoDimension[],
  xId: string,
  yId: string,
): ParameterMapModel {
  const xDimension = dimensions.find((dimension) => dimension.inputId === xId)
  const yDimension = dimensions.find((dimension) => dimension.inputId === yId)
  if (xDimension === undefined) {
    return { xBins: [], yBins: [], cells: [], minScore: null, maxScore: null, best: null }
  }
  const xBins = binsFor(xDimension)
  const singleDimension = yDimension === undefined || yId === xId
  const yBins = singleDimension ? [{ label: '', values: [] }] : binsFor(yDimension)
  const byKey = new Map<string, { best: WfoPersistedTrial; count: number }>()
  let minScore: number | null = null
  let maxScore: number | null = null
  let best: WfoPersistedTrial | null = null
  for (const trial of trials) {
    if (trial.score !== null) {
      minScore = minScore === null ? trial.score : Math.min(minScore, trial.score)
      maxScore = maxScore === null ? trial.score : Math.max(maxScore, trial.score)
      if (best === null || scoreRank(trial) > scoreRank(best)) {
        best = trial
      }
    }
    const xIndex = binIndex(xBins, trial.varied[xId])
    const yIndex = singleDimension ? 0 : binIndex(yBins, trial.varied[yId])
    if (xIndex < 0 || yIndex < 0) {
      continue
    }
    const key = `${xIndex}:${yIndex}`
    const existing = byKey.get(key)
    if (existing === undefined) {
      byKey.set(key, { best: trial, count: 1 })
    } else {
      existing.count += 1
      if (scoreRank(trial) > scoreRank(existing.best)) {
        existing.best = trial
      }
    }
  }
  const cells: ParameterMapCell[] = []
  for (let yIndex = 0; yIndex < yBins.length; yIndex += 1) {
    for (let xIndex = 0; xIndex < xBins.length; xIndex += 1) {
      const entry = byKey.get(`${xIndex}:${yIndex}`)
      cells.push({
        xIndex,
        yIndex,
        best: entry?.best ?? null,
        count: entry?.count ?? 0,
      })
    }
  }
  return { xBins, yBins, cells, minScore, maxScore, best }
}

export type ScatterPoint = {
  readonly x: number
  readonly score: number
  readonly top: boolean
}

export function scatterPoints(
  trials: readonly WfoPersistedTrial[],
  dimensions: readonly WfoDimension[],
  xId: string,
): readonly ScatterPoint[] {
  const dimension = dimensions.find((entry) => entry.inputId === xId)
  if (dimension === undefined) {
    return []
  }
  const ranked = rankTrials(trials.filter((trial) => trial.score !== null))
  const topCount = Math.max(1, Math.ceil(ranked.length * 0.1))
  const topThreshold = ranked.length === 0 ? null : (ranked[topCount - 1]?.score ?? null)
  const points: ScatterPoint[] = []
  for (const trial of trials) {
    if (trial.score === null) {
      continue
    }
    const value = trial.varied[xId]
    const numeric =
      typeof value === 'number' ? value : dimension.values.indexOf(value as PineInputValue)
    points.push({
      x: numeric,
      score: trial.score,
      top: topThreshold !== null && trial.score >= topThreshold,
    })
  }
  return points
}

// The batching gate the map view renders through: while a run
// streams, scored candidates can land hundreds at a time, and the
// model may only recompute on this cadence, never per candidate.
export const PARAMETER_MAP_BATCH_MS = 250

export type TrialBatcher = {
  push: (trial: WfoPersistedTrial) => void
  flushDue: (nowMs: number) => readonly WfoPersistedTrial[] | null
  pending: () => number
}

export function createTrialBatcher(firstFlushMs: number): TrialBatcher {
  let buffer: WfoPersistedTrial[] = []
  let lastFlushMs = firstFlushMs
  return {
    push: (trial) => {
      buffer.push(trial)
    },
    flushDue: (nowMs) => {
      if (buffer.length === 0 || nowMs - lastFlushMs < PARAMETER_MAP_BATCH_MS) {
        return null
      }
      const out = buffer
      buffer = []
      lastFlushMs = nowMs
      return out
    },
    pending: () => buffer.length,
  }
}
