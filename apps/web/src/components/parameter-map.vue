<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import { type WfoDimension } from '@dachart/shared/wfo.js'
import { type WfoPersistedTrial } from '@dachart/shared/wfo-persisted-trial.js'
import { formatNumber } from '../i18n'
import {
  buildParameterMap,
  defaultAxisPair,
  scatterPoints,
  type ParameterMapCell,
} from '../pine/parameter-map.js'
import ParameterScatter from './parameter-scatter.vue'
import TopSetsList from './top-sets-list.vue'

interface Props {
  trials: readonly WfoPersistedTrial[]
  dimensions: readonly WfoDimension[]
  scoreKind: 'stern' | 'calmar'
  running: boolean
  truncated: boolean
  testedDone: number
  testedTotal: number
}

const props = defineProps<Props>()
const emit = defineEmits<{ applyTrial: [trial: WfoPersistedTrial] }>()
const { t } = useI18n()

const _pair = defaultAxisPair(props.dimensions)
const _xId = ref<string>(_pair?.xId ?? '')
const _yId = ref<string>(_pair?.yId ?? '')
const _scatterOpen = ref(false)
const _selectedCell = ref<ParameterMapCell | undefined>(undefined)
const _selectedTrial = ref<WfoPersistedTrial | undefined>(undefined)

const _single = computed(() => props.dimensions.length === 1)
const _model = computed(() =>
  buildParameterMap(
    props.trials,
    props.dimensions,
    _xId.value,
    _single.value ? _xId.value : _yId.value,
  ),
)
const _points = computed(() => scatterPoints(props.trials, props.dimensions, _xId.value))
const _scoreName = computed(() => (props.scoreKind === 'stern' ? 'STERN' : 'Calmar'))

function format(value: number, digits = 1): string {
  return formatNumber(value, { minimumFractionDigits: digits, maximumFractionDigits: digits })
}

function dimensionTitle(id: string): string {
  return props.dimensions.find((dimension) => dimension.inputId === id)?.inputId ?? id
}

function swapAxes(): void {
  const x = _xId.value
  _xId.value = _yId.value
  _yId.value = x
  _selectedCell.value = undefined
}

// Colour comes only from theme tokens: the score's position in the
// observed range mixes the long/short token into the surface, so
// the map follows the app theme instead of a private palette.
function cellStyle(cell: ParameterMapCell): Record<string, string> {
  if (
    cell.best === null ||
    cell.best.score === null ||
    _model.value.minScore === null ||
    _model.value.maxScore === null
  ) {
    return {}
  }
  const min = _model.value.minScore
  const max = _model.value.maxScore
  const span = max - min === 0 ? 1 : max - min
  const position = (cell.best.score - min) / span
  const token = position >= 0.5 ? 'var(--color-long)' : 'var(--color-short)'
  const pct = Math.round(15 + Math.abs(position - 0.5) * 2 * 45)
  return { background: `color-mix(in srgb, ${token} ${pct}%, var(--color-surface))` }
}

function isBestCell(cell: ParameterMapCell): boolean {
  return (
    cell.best !== null &&
    _model.value.best !== null &&
    cell.best.tuple.join(',') === _model.value.best?.tuple.join(',')
  )
}

function cellLabel(cell: ParameterMapCell): string {
  if (cell.best === null || cell.best.score === null) {
    return ''
  }
  const xBin = _model.value.xBins[cell.xIndex]
  if (_single.value) {
    return t('tester.wfo.optimiser.stripLabel', {
      x: dimensionTitle(_xId.value),
      xValue: xBin?.label ?? '',
      metric: _scoreName.value,
      score: format(cell.best.score),
    })
  }
  const yBin = _model.value.yBins[cell.yIndex]
  return t('tester.wfo.optimiser.cellLabel', {
    x: dimensionTitle(_xId.value),
    xValue: xBin?.label ?? '',
    y: dimensionTitle(_yId.value),
    yValue: yBin?.label ?? '',
    metric: _scoreName.value,
    score: format(cell.best.score),
  })
}

function selectCell(cell: ParameterMapCell): void {
  if (cell.best === null) {
    return
  }
  _selectedCell.value = cell
  _selectedTrial.value = cell.best
}

function onSelectTrial(trial: WfoPersistedTrial): void {
  _selectedTrial.value = trial
}
</script>

<template>
  <section class="flex flex-col gap-2" data-testid="parameter-map">
    <div class="flex flex-wrap items-end gap-2">
      <label class="flex flex-col gap-0.5 text-[11px] text-muted">
        {{ t('tester.wfo.optimiser.axisX') }}
        <select
          v-model="_xId"
          class="min-h-8 rounded border border-border bg-surface px-2 py-1 text-[12px] text-fg outline-none focus:border-accent"
          data-testid="parameter-map-axis-x"
        >
          <option
            v-for="dimension in dimensions"
            :key="dimension.inputId"
            :value="dimension.inputId"
          >
            {{ dimension.inputId }}
          </option>
        </select>
      </label>
      <label v-if="!_single" class="flex flex-col gap-0.5 text-[11px] text-muted">
        {{ t('tester.wfo.optimiser.axisY') }}
        <select
          v-model="_yId"
          class="min-h-8 rounded border border-border bg-surface px-2 py-1 text-[12px] text-fg outline-none focus:border-accent"
          data-testid="parameter-map-axis-y"
        >
          <option
            v-for="dimension in dimensions"
            :key="dimension.inputId"
            :value="dimension.inputId"
          >
            {{ dimension.inputId }}
          </option>
        </select>
      </label>
      <button
        v-if="!_single"
        type="button"
        class="min-h-8 rounded border border-border px-2 py-1 text-[12px] text-fg outline-none focus:border-accent"
        data-testid="parameter-map-swap"
        @click="swapAxes"
      >
        ⇄ {{ t('tester.wfo.optimiser.swapAxes') }}
      </button>
      <span class="text-[12px] text-muted" data-testid="parameter-map-progress">
        {{ t('tester.wfo.optimiser.testedLine', { done: testedDone, total: testedTotal }) }}
      </span>
    </div>

    <div class="flex flex-col gap-2 min-[1100px]:flex-row">
      <div class="flex min-w-0 flex-1 flex-col gap-1">
        <!-- Both-axes scroll container: on a phone the grid pans
             instead of shrinking cells below a tappable size, and
             the axis labels stay pinned while it pans. -->
        <div class="max-h-[480px] overflow-auto" data-testid="parameter-map-scroll">
          <div
            class="grid"
            :style="{
              gridTemplateColumns: `${_single ? '0' : 'minmax(64px, auto)'} repeat(${_model.xBins.length}, minmax(40px, 1fr))`,
            }"
          >
            <div v-if="!_single" class="sticky left-0 top-0 z-10 bg-surface"></div>
            <div
              v-for="bin in _model.xBins"
              :key="`x-${bin.label}`"
              class="sticky top-0 z-[5] flex min-h-8 items-center justify-center bg-surface px-1 text-[11px] text-muted"
            >
              {{ bin.label }}
            </div>
            <template v-for="yBin in _model.yBins" :key="`row-${yBin.label}`">
              <div
                v-if="!_single"
                class="sticky left-0 z-[5] flex items-center bg-surface px-1 text-[11px] text-muted"
              >
                {{ yBin.label }}
              </div>
              <template
                v-for="cell in _model.cells.filter(
                  (entry) => entry.yIndex === _model.yBins.indexOf(yBin),
                )"
                :key="`${cell.xIndex}:${cell.yIndex}`"
              >
                <button
                  v-if="cell.best !== null"
                  type="button"
                  class="relative flex min-h-8 min-w-10 items-center justify-center border border-border px-1 text-[11px] text-fg outline-none focus:border-accent"
                  :class="isBestCell(cell) ? 'outline outline-2 outline-accent' : ''"
                  :style="cellStyle(cell)"
                  :aria-label="cellLabel(cell)"
                  data-testid="parameter-map-cell"
                  @click="selectCell(cell)"
                >
                  {{ cell.best.score === null ? '—' : format(cell.best.score) }}
                  <span
                    v-if="isBestCell(cell)"
                    class="absolute right-0 top-0 bg-accent px-0.5 text-[8px] font-bold text-white"
                  >
                    {{ t('tester.wfo.optimiser.bestTag') }}
                  </span>
                </button>
                <div
                  v-else
                  class="flex min-h-8 min-w-10 items-center justify-center border border-border bg-surface-muted text-[11px] text-muted"
                  data-testid="parameter-map-cell-untested"
                ></div>
              </template>
            </template>
          </div>
        </div>
        <p class="text-[11px] text-muted">
          {{ t('tester.wfo.optimiser.legend', { metric: _scoreName }) }}
          <template v-if="_model.minScore !== null && _model.maxScore !== null">
            ·
            {{
              t('tester.wfo.optimiser.observedRange', {
                min: format(_model.minScore),
                max: format(_model.maxScore),
              })
            }}
          </template>
        </p>
        <p v-if="_selectedCell" class="text-[12px] text-fg" data-testid="parameter-map-detail">
          {{ cellLabel(_selectedCell) }} ·
          {{ t('tester.wfo.optimiser.cellDetail', { count: _selectedCell.count }) }}
        </p>
        <p v-if="truncated" class="text-[11px] text-muted">
          {{ t('tester.wfo.optimiser.truncatedNote') }}
        </p>
        <div v-if="_selectedTrial" class="flex flex-wrap items-center gap-2">
          <button
            type="button"
            class="flex min-h-8 items-center rounded border border-accent bg-accent px-3 py-1 text-[12px] text-fg outline-none focus:border-accent disabled:opacity-40"
            :disabled="running"
            data-testid="parameter-map-apply"
            @click="emit('applyTrial', _selectedTrial)"
          >
            {{ t('tester.wfo.optimiser.applyButton') }}
          </button>
          <span v-if="running" class="text-[11px] text-muted">
            {{ t('tester.wfo.optimiser.applyDisabledRunning') }}
          </span>
        </div>
      </div>

      <div class="flex w-full flex-col gap-2 min-[1100px]:w-1/3">
        <div class="flex flex-col gap-1">
          <button
            type="button"
            class="self-start text-[12px] font-semibold min-[1100px]:hidden"
            data-testid="parameter-scatter-toggle"
            @click="_scatterOpen = !_scatterOpen"
          >
            {{ t('tester.wfo.optimiser.showScatter') }}
          </button>
          <h4 class="hidden text-[12px] font-semibold min-[1100px]:block">
            {{ t('tester.wfo.optimiser.scatterTitle') }}
          </h4>
          <div :class="_scatterOpen ? 'block' : 'hidden min-[1100px]:block'">
            <ParameterScatter :points="_points" />
          </div>
        </div>
        <TopSetsList
          :trials="trials"
          :score-kind="scoreKind"
          :running="running"
          @select="onSelectTrial"
          @apply-trial="emit('applyTrial', $event)"
        />
      </div>
    </div>
  </section>
</template>
