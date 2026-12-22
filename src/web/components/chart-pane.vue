<script setup lang="ts">
// One chart pane: symbol + timeframe + chart-type controls, the data window
// and the chart itself. Data comes from the market store (per-pane series
// cache); layout changes go through the layout store (which persists them).
// Clicking the pane makes it the active one -- the watchlist loads into it.

import { PhChartBar, PhChartLineUp, PhMagnifyingGlass, PhX } from "@phosphor-icons/vue";
import { computed, onMounted, ref, watch } from "vue";

import type { SymbolHit } from "../../shared/api-types.js";
import { CRYPTO_TIMEFRAMES, type Candle } from "../../shared/candle.js";
import { toHeikinAshi } from "../../shared/heikin-ashi.js";
import type { ChartType, PaneState } from "../../shared/layout.js";
import { useAuthStore } from "../stores/auth-store";
import { useLayoutStore } from "../stores/layout-store";
import { useMarketStore } from "../stores/market-store";
import AppButton from "./app-button.vue";
import CandleChart, { type HoverBar } from "./candle-chart.vue";
import DataWindow from "./data-window.vue";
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

const _searchOpen = ref(false);
const _hover = ref<HoverBar | undefined>(undefined);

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
    <CandleChart
      :candles="_display"
      :live-candle="_displayLive"
      :height="_chartHeight"
      @crosshair="_hover = $event"
    />
  </section>
</template>
