<script setup lang="ts">
import { computed } from 'vue'

import { type MonteCarloBandPoint } from '@dachart/shared/monte-carlo-band-point.interface.js'
import { formatNumber } from '../i18n'

interface Props {
  bands: readonly MonteCarloBandPoint[]
  /** The recorded order's own equity at the bands' steps. */
  recordedPath: readonly number[]
  /** The ruin line's equity, drawn when it falls inside the fan. */
  ruinFloor?: number | undefined
  ruinLabel: string
  chartLabel: string
}

const props = defineProps<Props>()

// A fixed view box keeps the geometry a pure function of the
// bands: the chart scales to the panel width on any device and
// the band shapes stay comparable between runs.
const WIDTH = 640
const HEIGHT = 190
const PAD_TOP = 8
const PAD_BOTTOM = 16
const PAD_X = 6

const _domain = computed(() => {
  let min = Number.POSITIVE_INFINITY
  let max = Number.NEGATIVE_INFINITY
  for (const band of props.bands) {
    min = Math.min(min, band.p5)
    max = Math.max(max, band.p95)
  }
  for (const value of props.recordedPath) {
    min = Math.min(min, value)
    max = Math.max(max, value)
  }
  if (!Number.isFinite(min) || !Number.isFinite(max) || max <= min) {
    return { min: 0, max: 1 }
  }
  const pad = (max - min) * 0.05
  return { min: min - pad, max: max + pad }
})

function x(step: number): number {
  const last = props.bands[props.bands.length - 1]?.step ?? 1
  return PAD_X + (step / Math.max(last, 1)) * (WIDTH - PAD_X * 2)
}

function y(value: number): number {
  const { min, max } = _domain.value
  const usable = HEIGHT - PAD_TOP - PAD_BOTTOM
  return PAD_TOP + (1 - (value - min) / (max - min)) * usable
}

function bandPath(low: 'p5' | 'p25', high: 'p75' | 'p95'): string {
  const top = props.bands.map((band) => `${x(band.step).toFixed(1)},${y(band[high]).toFixed(1)}`)
  const bottom = [...props.bands]
    .reverse()
    .map((band) => `${x(band.step).toFixed(1)},${y(band[low]).toFixed(1)}`)
  return `M${[...top, ...bottom].join(' L')} Z`
}

function linePath(values: readonly number[]): string {
  return values
    .map((value, index) => {
      const band = props.bands[index]
      const step = band === undefined ? index : band.step
      return `${index === 0 ? 'M' : 'L'}${x(step).toFixed(1)},${y(value).toFixed(1)}`
    })
    .join(' ')
}

const _outerBand = computed(() => bandPath('p5', 'p95'))
const _innerBand = computed(() => bandPath('p25', 'p75'))
const _medianLine = computed(() => linePath(props.bands.map((band) => band.median)))
const _recordedLine = computed(() => linePath(props.recordedPath))
const _ruinY = computed(() => (props.ruinFloor === undefined ? undefined : y(props.ruinFloor)))
const _ruinVisible = computed(
  () =>
    _ruinY.value !== undefined && _ruinY.value >= PAD_TOP && _ruinY.value <= HEIGHT - PAD_BOTTOM,
)
const _maxLabel = computed(() => formatNumber(_domain.value.max, { maximumFractionDigits: 0 }))
const _minLabel = computed(() => formatNumber(_domain.value.min, { maximumFractionDigits: 0 }))
const _lastStep = computed(() => props.bands[props.bands.length - 1]?.step ?? 0)
</script>

<template>
  <figure class="w-full" data-testid="tester-monte-carlo-fan">
    <svg
      class="h-auto w-full"
      :viewBox="`0 0 ${WIDTH} ${HEIGHT}`"
      role="img"
      :aria-label="props.chartLabel"
    >
      <path :d="_outerBand" class="fill-accent opacity-[0.10]" stroke="none" />
      <path :d="_innerBand" class="fill-accent opacity-[0.18]" stroke="none" />
      <line
        v-if="_ruinVisible"
        :x1="PAD_X"
        :x2="WIDTH - PAD_X"
        :y1="_ruinY"
        :y2="_ruinY"
        class="stroke-short"
        stroke-width="1"
        stroke-dasharray="5 4"
        opacity="0.8"
      />
      <text
        v-if="_ruinVisible"
        :x="WIDTH - PAD_X"
        :y="(_ruinY ?? 0) - 3"
        text-anchor="end"
        class="fill-short text-[9px]"
      >
        {{ props.ruinLabel }}
      </text>
      <path
        :d="_medianLine"
        class="stroke-accent"
        fill="none"
        stroke-width="1.5"
        stroke-linejoin="round"
      />
      <path
        :d="_recordedLine"
        class="stroke-fg"
        fill="none"
        stroke-width="1.25"
        stroke-dasharray="4 3"
        opacity="0.75"
      />
      <text :x="PAD_X" :y="PAD_TOP + 2" class="fill-muted text-[9px]">{{ _maxLabel }}</text>
      <text :x="PAD_X" :y="HEIGHT - PAD_BOTTOM - 2" class="fill-muted text-[9px]">
        {{ _minLabel }}
      </text>
      <text :x="PAD_X" :y="HEIGHT - 3" class="fill-muted text-[9px]">0</text>
      <text :x="WIDTH - PAD_X" :y="HEIGHT - 3" text-anchor="end" class="fill-muted text-[9px]">
        {{ _lastStep }}
      </text>
    </svg>
  </figure>
</template>
