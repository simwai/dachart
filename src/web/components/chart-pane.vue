<script setup lang="ts">
// One chart pane: symbol + timeframe + chart-type controls, the data window
// and the chart itself. Data comes from the market store (per-pane series
// cache); layout changes go through the layout store (which persists them).
// Clicking the pane makes it the active one -- the watchlist loads into it.

import { PhChartBar, PhChartLineUp, PhMagnifyingGlass, PhX } from "@phosphor-icons/vue";
import type { LogicalRange } from "lightweight-charts";
import { computed, onMounted, ref, watch } from "vue";

import type { SymbolHit } from "../../shared/api-types.js";
import { CRYPTO_TIMEFRAMES, type Candle } from "../../shared/candle.js";
import { toHeikinAshi } from "../../shared/heikin-ashi.js";
import type { ChartType, PaneState } from "../../shared/layout.js";
import { CHART_THEME } from "../chart-theme";
import { buildGraphicsItems } from "../pine/script-graphics";
import { useAuthStore } from "../stores/auth-store";
import { useDrawingStore } from "../stores/drawing-store";
import { useLayoutStore } from "../stores/layout-store";
import { useMarketStore } from "../stores/market-store";
import { usePineStore } from "../stores/pine-store";
import AppButton from "./app-button.vue";
import CandleChart, { type HoverBar, type TradeMarker } from "./candle-chart.vue";
import DataWindow from "./data-window.vue";
import DrawingToolbar from "./drawing-toolbar.vue";
import StrategyTester from "./strategy-tester.vue";
import SubPaneChart from "./sub-pane-chart.vue";
import SymbolSearch from "./symbol-search.vue";

interface Props {
  index: number;
  pane: PaneState;
  removable: boolean;
}

const props = defineProps<Props>();

const emit = defineEmits<{ activate: [] }>();

const auth = useAuthStore();
const layout = useLayoutStore();
const market = useMarketStore();
const pine = usePineStore();
const drawing = useDrawingStore();

/** This pane's manual drawings, from the layout-wide drawing store. */
const _paneDrawings = computed(() => drawing.drawingsForPane(props.index));

const _searchOpen = ref(false);
const _hover = ref<HoverBar | undefined>(undefined);
const _mainChart = ref<InstanceType<typeof CandleChart> | undefined>(undefined);
const _subChart = ref<InstanceType<typeof SubPaneChart> | undefined>(undefined);
let _syncingRange = false;

const _raw = computed(() => market.seriesFor(props.pane));
const _rawLive = computed(() => market.liveFor(props.pane));

const _display = computed<readonly Candle[]>(() =>
  props.pane.chartType === "heikin-ashi" ? toHeikinAshi(_raw.value) : _raw.value,
);

const _displayLive = computed<Candle | undefined>(() => {
  const live = _rawLive.value;
  if (!live) {
    return undefined;
  }
  if (props.pane.chartType !== "heikin-ashi") {
    return live;
  }
  // The HA live bar is the HA transform of the raw series plus the live bar.
  const combined = toHeikinAshi([..._raw.value, live]);
  return combined[combined.length - 1];
});

const _windowBar = computed<HoverBar | undefined>(() => {
  if (_hover.value) {
    return _hover.value;
  }
  const last = _displayLive.value ?? _display.value[_display.value.length - 1];
  if (!last) {
    return undefined;
  }
  return {
    timeMs: last.timeMs,
    open: last.open,
    high: last.high,
    low: last.low,
    close: last.close,
  };
});

const _isLive = computed(
  () =>
    props.pane.source === "bybit" && market.streamState === "live" && _rawLive.value !== undefined,
);

const _chartHeight = computed(() => (layout.panes.length <= 2 ? 340 : 280));

// --- Pine layer (only on the pane the last run targeted) ---

const _pineResult = computed(() =>
  pine.resultPane === props.index && pine.status !== "idle" ? pine.result : undefined,
);

const _mainSeries = computed(
  () => _pineResult.value?.series.filter((s) => s.pane === "main") ?? [],
);
const _subSeries = computed(() => _pineResult.value?.series.filter((s) => s.pane === "sub") ?? []);
const _runCandles = computed(() => pine.runCandles);
const _barTimes = computed(() => _runCandles.value.map((candle) => candle.time / 1000));

const _mainGraphics = computed(() => {
  const result = _pineResult.value;
  if (!result) {
    return undefined;
  }
  return buildGraphicsItems(
    result.meta?.overlay ? result.drawings : [],
    result.fills,
    _mainSeries.value,
    _runCandles.value,
  );
});

const _subGraphics = computed(() => {
  const result = _pineResult.value;
  if (!result) {
    return undefined;
  }
  return buildGraphicsItems(
    result.meta?.overlay ? [] : result.drawings,
    result.fills,
    _subSeries.value,
    _runCandles.value,
  );
});

const _hasSubPane = computed(
  () => _subSeries.value.length > 0 || (_subGraphics.value?.items.length ?? 0) > 0,
);

// The debugger's halted bar on this pane, as a chart marker time.
const _debugTimeMs = computed<number | undefined>(() => {
  const halt = pine.debugHalt;
  if (!halt || pine.debugPane !== props.index || pine.debugStatus !== "halted") {
    return undefined;
  }
  return pine.debugCandles[halt.bar]?.time;
});

const _tradeMarkers = computed<readonly TradeMarker[]>(() => {
  const result = _pineResult.value;
  if (!result || result.meta?.kind !== "strategy") {
    return [];
  }
  const markers: TradeMarker[] = [];
  for (const trade of result.trades) {
    markers.push({
      timeMs: trade.entryTimeMs,
      position: trade.direction === "long" ? "belowBar" : "aboveBar",
      shape: trade.direction === "long" ? "arrowUp" : "arrowDown",
      color: trade.direction === "long" ? CHART_THEME.up : CHART_THEME.down,
      text: trade.entryId ?? "Entry",
    });
    markers.push({
      timeMs: trade.exitTimeMs,
      position: trade.direction === "long" ? "aboveBar" : "belowBar",
      shape: trade.direction === "long" ? "arrowDown" : "arrowUp",
      color: trade.direction === "long" ? CHART_THEME.up : CHART_THEME.down,
      text: trade.exitId ?? "Exit",
    });
  }
  const open = result.openPosition;
  if (open?.entryTimeMs !== undefined) {
    markers.push({
      timeMs: open.entryTimeMs,
      position: open.size > 0 ? "belowBar" : "aboveBar",
      shape: open.size > 0 ? "arrowUp" : "arrowDown",
      color: open.size > 0 ? CHART_THEME.up : CHART_THEME.down,
      text: "Open",
    });
  }
  return markers;
});

function onMainRange(range: LogicalRange | null): void {
  if (_syncingRange) {
    return;
  }
  _syncingRange = true;
  _subChart.value?.applyRange(range);
  _syncingRange = false;
}

function onSubRange(range: LogicalRange | null): void {
  if (_syncingRange) {
    return;
  }
  _syncingRange = true;
  _mainChart.value?.applyRange(range);
  _syncingRange = false;
}

function _load(): void {
  const token = auth.accessToken;
  if (token) {
    void market.loadSeries(token, props.pane);
  }
}

onMounted(_load);

watch(() => [props.pane.symbolId, props.pane.source, props.pane.timeframe], _load);

function onTimeframe(event: Event): void {
  layout.updatePane(props.index, {
    timeframe: (event.target as HTMLSelectElement).value,
  });
}

function onChartType(chartType: ChartType): void {
  layout.updatePane(props.index, { chartType });
}

function onSelectSymbol(hit: SymbolHit): void {
  _searchOpen.value = false;
  layout.updatePane(props.index, { symbolId: hit.symbolId, source: hit.source });
}
</script>

<template>
  <section
    class="flex flex-col gap-1 rounded-[var(--radius-card)] border border-border bg-surface p-2"
    :data-testid="`chart-pane-${props.index}`"
    @click="emit('activate')"
  >
    <header class="flex flex-wrap items-center gap-1.5">
      <div class="relative">
        <AppButton
          :icon="PhMagnifyingGlass"
          :label="props.pane.symbolId"
          :tooltip="`Change symbol (${props.pane.source === 'bybit' ? 'Bybit perpetual' : 'Yahoo listing'})`"
          testid="pane-symbol"
          @click="_searchOpen = !_searchOpen"
        />
        <SymbolSearch v-if="_searchOpen" @select="onSelectSymbol" @close="_searchOpen = false" />
      </div>
      <select
        v-if="props.pane.source === 'bybit'"
        :value="props.pane.timeframe"
        data-testid="pane-timeframe"
        aria-label="Timeframe"
        class="rounded-md border border-border bg-surface-muted px-1.5 py-1.5 text-[13px] text-fg"
        @change="onTimeframe"
      >
        <option v-for="timeframe in CRYPTO_TIMEFRAMES" :key="timeframe" :value="timeframe">
          {{ timeframe }}
        </option>
      </select>
      <span
        v-else
        class="rounded-md border border-border bg-surface-muted px-1.5 py-1.5 text-[13px] text-muted"
      >
        1d
      </span>
      <div class="flex gap-1" role="group" aria-label="Chart type">
        <AppButton
          :icon="PhChartBar"
          label="Candles"
          :active="props.pane.chartType === 'candles'"
          variant="ghost"
          testid="chart-type-candles"
          @click="onChartType('candles')"
        />
        <AppButton
          :icon="PhChartLineUp"
          label="Heikin Ashi"
          :active="props.pane.chartType === 'heikin-ashi'"
          variant="ghost"
          testid="chart-type-heikin"
          @click="onChartType('heikin-ashi')"
        />
      </div>
      <span
        v-if="props.pane.source === 'bybit'"
        class="ml-1 flex items-center gap-1 text-[11px] uppercase tracking-wide"
        :class="_isLive ? 'text-long' : 'text-muted'"
      >
        <span
          class="inline-block h-1.5 w-1.5 rounded-full"
          :class="_isLive ? 'bg-long' : 'bg-muted'"
        />
        {{ _isLive ? "Live" : market.streamState }}
      </span>
      <span class="flex-1" />
      <AppButton
        v-if="props.removable"
        :icon="PhX"
        tooltip="Remove pane"
        variant="ghost"
        testid="pane-remove"
        @click="layout.removePane(props.index)"
      />
    </header>
    <DataWindow :bar="_windowBar" />
    <p v-if="_pineResult?.meta" class="text-[11px] text-muted" data-testid="pane-script-title">
      Pine: {{ _pineResult.meta.title }}
      <span v-if="pine.status === 'running'">— running…</span>
    </p>
    <div class="flex gap-1">
      <DrawingToolbar :pane-index="props.index" />
      <div class="min-w-0 flex-1">
        <CandleChart
          ref="_mainChart"
          :candles="_display"
          :live-candle="_displayLive"
          :height="_chartHeight"
          :plot-series="_pineResult ? _mainSeries : undefined"
          :plot-candles="_pineResult ? _runCandles : undefined"
          :graphics-items="_mainGraphics?.items"
          :graphics-bar-times="_barTimes"
          :trade-markers="_tradeMarkers"
          :debug-bar-time-ms="_debugTimeMs"
          :drawings="_paneDrawings"
          :drawing-tool="drawing.tool"
          :magnet="drawing.magnet"
          :selected-drawing-id="drawing.selectedId"
          :pane-index="props.index"
          @crosshair="_hover = $event"
          @range-change="onMainRange"
          @drawing-add="drawing.addDrawing"
          @drawing-update="drawing.updateDrawing"
          @drawing-select="drawing.select"
          @drawing-delete-selected="drawing.removeSelected"
        />
      </div>
    </div>
    <SubPaneChart
      v-if="_hasSubPane"
      ref="_subChart"
      :series="_subSeries"
      :candles="_runCandles"
      :graphics-items="_subGraphics?.items"
      :graphics-bar-times="_barTimes"
      @range-change="onSubRange"
    />
    <StrategyTester v-if="_pineResult?.meta?.kind === 'strategy'" :result="_pineResult" />
  </section>
</template>
