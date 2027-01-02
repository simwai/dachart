<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import type { Candle } from '@dachart/shared/candle.interface.js'
import { timeframeMs } from '@dachart/shared/candle-helpers.js'
import type { Drawing } from '@dachart/shared/drawing.js'
import { gridColumns } from '@dachart/shared/layout.js'
import { type PineCandle } from '@dachart/shared/pine-candle.interface.js'
import { type PineSeriesView } from '@dachart/shared/pine-series-view.interface.js'
import type { PublishedPane, PublishedStudy } from '@dachart/shared/share.js'
import { type ShareView } from '@dachart/shared/share-view.interface.js'
import { fetchShareCandles, fetchShareView } from '../api/share-client'
import brandMarkUrl from '../assets/dachart-mark.svg'
import { resolveScaleSettings } from '../utils/chart/chart-scale'
import CandleChart from '../components/candle-chart.vue'
import PineTables from '../components/pine-tables.vue'
import SubPaneChart from '../components/sub-pane-chart.vue'
import { formatDateTime } from '../i18n'
import { testerRangeLabelText } from '../i18n/tester-range-label'
import { buildGraphicsItems } from '../pine/script-graphics'
import { type GraphicsItem } from '../pine/graphics-item.type'
import { assignMainPaneScales, assignSubPaneScales } from '../pine/series-scale'
import { type SeriesScaleAssignment } from '../pine/series-scale-assignment.interface'
import { toRenderStudy } from '../pine/share-render'
import { type RenderStudy } from '../pine/render-study.interface'
import { buildLegendValues } from '../pine/study-legend'
import { type StudyLegendValue } from '../pine/study-legend-value.interface'
import { buildTradeMarkersFromParts } from '../pine/trade-markers'
import { type TradeMarker } from '../pine/trade-marker.interface.js'
import {
  filterTradesToWindow,
  formatTesterRangeLabel,
  isEntryInWindow,
  resolveTesterWindow,
  testerDataBounds,
} from '@dachart/shared/tester-range.js'
import { type TesterRangeWindow } from '@dachart/shared/tester-range-window.interface.js'

interface Props {
  token: string
}

const props = defineProps<Props>()

const { t } = useI18n()

const CANDLES_REFRESH_MS = 30_000

const _view = ref<ShareView | undefined>(undefined)
const _failed = ref(false)
const _candles = ref<ReadonlyArray<readonly Candle[]>>([])

let _timer: ReturnType<typeof setInterval> | undefined

const _publishedLabel = computed(() => {
  const view = _view.value
  if (view === undefined) {
    return ''
  }
  const seconds = Number(view.publishedAt)
  if (!Number.isFinite(seconds) || seconds <= 0) {
    return ''
  }
  return formatDateTime(new Date(seconds * 1000))
})

interface PanelModel {
  readonly study: PublishedStudy
  readonly render: RenderStudy
  readonly series: readonly PineSeriesView[]
  readonly assignments: ReadonlyMap<PineSeriesView, SeriesScaleAssignment>
  readonly graphics: readonly GraphicsItem[]
  readonly barTimes: readonly number[]
  readonly title: string
  readonly values: readonly StudyLegendValue[]
}

interface PaneModel {
  readonly pane: PublishedPane
  readonly mainSeries: readonly PineSeriesView[]
  readonly mainAssignments: ReadonlyMap<PineSeriesView, SeriesScaleAssignment>
  readonly mainGraphics: readonly GraphicsItem[]
  readonly barTimes: readonly number[]
  readonly plotCandles: readonly PineCandle[]
  readonly markers: readonly TradeMarker[]
  readonly legends: ReadonlyArray<{
    study: PublishedStudy
    values: readonly StudyLegendValue[]
    testerRangeLabel?: string
  }>
  readonly panels: readonly PanelModel[]
  readonly tableSets: ReadonlyArray<{ study: PublishedStudy; tables: RenderStudy['tables'] }>
}

function mainSeriesOf(render: RenderStudy): readonly PineSeriesView[] {
  return render.series.filter((entry) => entry.pane === 'main')
}

function subSeriesOf(render: RenderStudy): readonly PineSeriesView[] {
  return render.series.filter((entry) => entry.pane === 'sub')
}

// The window the owner measured a study over, resolved against the
// published bars; an unresolvable selection falls back to no window.
function studyWindow(study: PublishedStudy, render: RenderStudy): TesterRangeWindow | undefined {
  const resolution = resolveTesterWindow(study.testerRange, testerDataBounds(render.candles))
  return resolution.status === 'ok' ? resolution.window : undefined
}

function buildPaneModel(pane: PublishedPane): PaneModel {
  const side = resolveScaleSettings(pane.scale).side
  const renders = pane.studies.map((study) => ({ study, render: toRenderStudy(study) }))
  const mainAssignments = new Map<PineSeriesView, SeriesScaleAssignment>()
  for (const { study, render } of renders) {
    const views = mainSeriesOf(render)
    const byId = assignMainPaneScales(views, render.candles, {
      declaredScale: study.declaredScale,
      side,
    })
    for (const view of views) {
      const assignment = byId.get(view.id)
      if (assignment) {
        mainAssignments.set(view, assignment)
      }
    }
  }
  const panels: PanelModel[] = []
  for (const { study, render } of renders) {
    const series = subSeriesOf(render)
    const graphics = buildGraphicsItems(
      render.meta?.overlay ? [] : render.drawings,
      render.fills,
      series,
      render.candles,
    ).items
    if (render.meta?.overlay === true || (series.length === 0 && graphics.length === 0)) {
      continue
    }
    const byId = assignSubPaneScales(series)
    const assignments = new Map<PineSeriesView, SeriesScaleAssignment>()
    for (const view of series) {
      const assignment = byId.get(view.id)
      if (assignment) {
        assignments.set(view, assignment)
      }
    }
    panels.push({
      study,
      render,
      series,
      assignments,
      graphics,
      barTimes: render.candles.map((candle) => candle.time / 1000),
      title: render.meta?.title ?? study.name,
      values: buildLegendValues(series),
    })
  }
  const plotCandles = renders[0]?.render.candles ?? []
  return {
    pane,
    mainSeries: renders.flatMap(({ render }) => mainSeriesOf(render)),
    mainAssignments,
    mainGraphics: renders.flatMap(
      ({ render }) =>
        buildGraphicsItems(
          render.meta?.overlay ? render.drawings : [],
          render.fills,
          mainSeriesOf(render),
          render.candles,
        ).items,
    ),
    barTimes: plotCandles.map((candle) => candle.time / 1000),
    plotCandles,
    markers: renders.flatMap(({ study, render }) => {
      const window = studyWindow(study, render)
      const trades =
        window === undefined ? render.trades : filterTradesToWindow(render.trades, window)
      const openPosition =
        window === undefined ||
        render.openPosition?.entryTimeMs === undefined ||
        isEntryInWindow(render.openPosition.entryTimeMs, window)
          ? render.openPosition
          : undefined
      return buildTradeMarkersFromParts(render.meta, trades, openPosition, {
        candles: render.candles,
        drawings: render.drawings,
      })
    }),
    legends: renders.map(({ study, render }) => {
      const window = studyWindow(study, render)
      return {
        study,
        values: buildLegendValues(
          render.meta?.overlay ? mainSeriesOf(render) : subSeriesOf(render),
        ),
        ...(render.meta?.kind === 'strategy' && window !== undefined
          ? {
              testerRangeLabel: formatTesterRangeLabel(
                window,
                filterTradesToWindow(render.trades, window).length,
                testerRangeLabelText(filterTradesToWindow(render.trades, window).length),
              ),
            }
          : {}),
      }
    }),
    panels,
    tableSets: renders
      .filter(({ render }) => render.tables.length > 0)
      .map(({ study, render }) => ({ study, tables: render.tables })),
  }
}

const _paneModels = computed<readonly PaneModel[]>(() =>
  (_view.value?.panes ?? []).map(buildPaneModel),
)

function paneDrawings(paneIndex: number): readonly Drawing[] {
  return (_view.value?.drawings ?? []).filter((drawing) => drawing.paneIndex === paneIndex)
}

function mainHeight(paneCount: number): number {
  return paneCount > 1 ? 340 : 460
}

async function loadCandles(): Promise<void> {
  const view = _view.value
  if (view === undefined) {
    return
  }
  const loaded = await Promise.all(
    view.panes.map(async (pane) => {
      const result = await fetchShareCandles(props.token, pane)
      return result.ok ? result.value.candles : []
    }),
  )
  _candles.value = loaded
}

onMounted(async () => {
  const result = await fetchShareView(props.token)
  if (!result.ok) {
    _failed.value = true
    return
  }
  _view.value = result.value
  await loadCandles()
  _timer = setInterval(() => {
    void loadCandles()
  }, CANDLES_REFRESH_MS)
})

onUnmounted(() => {
  if (_timer !== undefined) {
    clearInterval(_timer)
    _timer = undefined
  }
})
</script>

<template>
  <div class="share-view flex min-h-dvh flex-col bg-bg text-fg" data-testid="share-view">
    <header class="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-border px-3 py-2">
      <span class="flex items-center gap-2" aria-label="DaChart">
        <img
          :src="brandMarkUrl"
          alt=""
          class="h-5 w-auto shrink-0"
          data-testid="share-brand-mark"
        />
        <span class="text-title font-semibold tracking-display">DaChart</span>
      </span>
      <span v-if="_view" class="min-w-0 truncate text-body text-muted">
        {{ _view.layoutName }}
      </span>
      <span
        class="rounded-full border border-border px-2 py-0.5 text-caption text-muted"
        data-testid="share-readonly-badge"
      >
        {{ t('share.readOnly') }}
      </span>
      <span class="flex-1" />
      <a
        href="/"
        class="rounded-md bg-accent px-2.5 py-1.5 text-body font-medium text-white"
        data-testid="share-open-app"
      >
        {{ t('share.openApp') }}
      </a>
    </header>

    <main v-if="_failed" class="flex flex-1 items-center justify-center p-6">
      <div class="max-w-sm text-center" data-testid="share-error">
        <p class="text-title font-medium">{{ t('share.linkInactiveTitle') }}</p>
        <p class="mt-1 text-body text-muted">
          {{ t('share.linkInactiveBody') }}
        </p>
      </div>
    </main>

    <main v-else-if="_view" class="flex flex-1 flex-col gap-2 p-2">
      <div
        class="share-grid grid gap-2"
        :style="{
          gridTemplateColumns: `repeat(${gridColumns(_view.panes.length)}, minmax(0, 1fr))`,
        }"
        data-testid="pane-grid"
      >
        <section
          v-for="(model, paneIndex) in _paneModels"
          :key="paneIndex"
          class="flex min-w-0 flex-col overflow-hidden rounded-md border border-border bg-surface"
          :data-testid="`chart-pane-${paneIndex}`"
        >
          <div class="flex flex-wrap items-center gap-x-2 gap-y-0.5 px-2 pt-1.5 text-label">
            <span class="font-medium">{{ model.pane.symbolId }}</span>
            <span class="text-muted">{{ model.pane.timeframe }} · {{ model.pane.source }}</span>
          </div>
          <div
            v-for="legend in model.legends"
            :key="legend.study.instanceId"
            class="flex items-center gap-1 px-2 pt-0.5 text-caption text-muted"
            :data-testid="`study-legend-${legend.study.instanceId}`"
          >
            <span class="max-w-[45%] min-w-0 shrink-0 truncate">
              {{ legend.study.meta?.title ?? legend.study.name }}
            </span>
            <span
              v-for="value in legend.values"
              :key="value.title"
              class="numeric shrink-0"
              :style="value.color ? { color: value.color } : undefined"
              :title="value.title"
            >
              {{ value.text }}
            </span>
            <span
              v-if="legend.testerRangeLabel"
              class="shrink-0"
              :data-testid="`share-tester-range-${legend.study.instanceId}`"
            >
              {{ t('share.testerRange', { label: legend.testerRangeLabel }) }}
            </span>
          </div>
          <div class="share-chart-stage relative">
            <CandleChart
              :candles="_candles[paneIndex] ?? []"
              :height="mainHeight(_view.panes.length)"
              :scale-settings="resolveScaleSettings(model.pane.scale)"
              :bar-duration-ms="timeframeMs(model.pane.timeframe)"
              :plot-series="model.pane.studies.length > 0 ? model.mainSeries : undefined"
              :plot-candles="model.pane.studies.length > 0 ? model.plotCandles : undefined"
              :plot-scale-assignments="
                model.pane.studies.length > 0 ? model.mainAssignments : undefined
              "
              :graphics-items="model.pane.studies.length > 0 ? model.mainGraphics : undefined"
              :graphics-bar-times="model.barTimes"
              :trade-markers="model.markers"
              :drawings="paneDrawings(paneIndex)"
              :pane-index="paneIndex"
              watermark
            />
          </div>
          <SubPaneChart
            v-for="panel in model.panels"
            :key="panel.study.instanceId"
            class="share-subpane"
            :height="150"
            :series="panel.series"
            :scale-assignments="panel.assignments"
            :candles="panel.render.candles"
            :graphics-items="panel.graphics"
            :graphics-bar-times="panel.barTimes"
            :title="panel.title"
            :legend-values="panel.values"
          />
        </section>
      </div>

      <template v-for="(model, paneIndex) in _paneModels" :key="`tables-${paneIndex}`">
        <PineTables
          v-for="set in model.tableSets"
          :key="set.study.instanceId"
          :heading="set.study.meta?.title ?? set.study.name"
          :tables="set.tables"
        />
      </template>

      <footer class="px-1 pt-1 pb-2 text-label text-muted">
        {{ t('share.footer', { date: _publishedLabel }) }}
      </footer>
    </main>

    <main v-else class="flex flex-1 items-center justify-center p-6">
      <p class="text-body text-muted" role="status">{{ t('share.loading') }}</p>
    </main>
  </div>
</template>

<style scoped>
.share-chart-stage {
  position: relative;
}

/* A shared view is read-only: the sub-pane's settings and remove
   buttons are editing chrome and never render here. */
.share-subpane :deep(.legend-btn) {
  display: none;
}

.share-subpane :deep(.stack-moves) {
  display: none;
}

@media (max-width: 768px) {
  .share-grid {
    grid-template-columns: minmax(0, 1fr) !important;
  }
}
</style>
