<script setup lang="ts">
// Strategy tester (VISUAL ONLY, per SPEC): the engine's own trade list,
// summary and equity curve for the strategy on screen. DaChart does not
// measure strategies -- real measurement stays in the Python WF engine --
// so every number here is labelled as the engine's output for these bars
// and settings, nothing more.

import {
  LineSeries,
  createChart,
  type IChartApi,
  type ISeriesApi,
  type UTCTimestamp,
} from "lightweight-charts";
import { computed, onMounted, onUnmounted, ref, watch } from "vue";

import type { PineRunResult } from "../../shared/pine.js";
import { CHART_THEME } from "../chart-theme";

interface Props {
  result: PineRunResult;
}

const props = defineProps<Props>();

/** Rows rendered in the trades table; the full list stays in the result. */
const MAX_TRADE_ROWS = 200;

const _summary = computed(() => props.result.summary);
const _trades = computed(() => props.result.trades);
const _shownTrades = computed(() => _trades.value.slice(-MAX_TRADE_ROWS).reverse());
const _open = computed(() => props.result.openPosition);

const container = ref<HTMLDivElement | undefined>(undefined);
let _chart: IChartApi | undefined;
let _equitySeries: ISeriesApi<"Line"> | undefined;
let _resizeObserver: ResizeObserver | undefined;

function format(value: number, digits = 2): string {
  return value.toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

function formatTime(timeMs: number): string {
  return new Date(timeMs).toISOString().slice(0, 16).replace("T", " ");
}

function applyEquity(): void {
  if (!_chart) {
    return;
  }
  if (_equitySeries) {
    _chart.removeSeries(_equitySeries);
    _equitySeries = undefined;
  }
  const line = _chart.addSeries(LineSeries, {
    color: CHART_THEME.crosshair,
    lineWidth: 1,
    priceLineVisible: false,
    lastValueVisible: true,
    crosshairMarkerVisible: false,
  });
  line.setData(
    props.result.equity.map((point) => ({
      time: Math.floor(point.timeMs / 1000) as UTCTimestamp,
      value: point.equity,
    })),
  );
  _equitySeries = line;
  _chart.timeScale().fitContent();
}

onMounted(() => {
  if (!container.value) {
    return;
  }
  _chart = createChart(container.value, {
    height: 110,
    layout: {
      background: { color: CHART_THEME.background },
      textColor: CHART_THEME.text,
      fontFamily: "Consolas, 'Cascadia Code', monospace",
    },
    grid: {
      vertLines: { color: CHART_THEME.grid },
      horzLines: { color: CHART_THEME.grid },
    },
    timeScale: { timeVisible: true, secondsVisible: false },
  });
  applyEquity();
  _resizeObserver = new ResizeObserver((entries) => {
    const entry = entries[0];
    if (entry && _chart) {
      _chart.applyOptions({ width: entry.contentRect.width });
    }
  });
  _resizeObserver.observe(container.value);
});

watch(() => props.result, applyEquity);

onUnmounted(() => {
  _resizeObserver?.disconnect();
  _chart?.remove();
  _chart = undefined;
});
</script>

<template>
  <section
    class="flex flex-col gap-2 rounded-[var(--radius-card)] border border-border bg-surface p-2"
    data-testid="strategy-tester"
  >
    <header class="flex items-baseline gap-2">
      <h3 class="text-[13px] font-semibold">Strategy tester</h3>
      <span class="text-[11px] text-muted">
        Engine output for these bars and settings -- visual check only, not a measurement.
      </span>
    </header>
    <div v-if="_summary" class="flex flex-wrap gap-x-5 gap-y-1 text-[13px]">
      <span>
        Net profit
        <strong
          class="numeric"
          :class="_summary.netProfit >= 0 ? 'text-long' : 'text-short'"
          data-testid="tester-net-profit"
        >
          {{ format(_summary.netProfit) }}
        </strong>
      </span>
      <span>
        Closed trades
        <strong class="numeric" data-testid="tester-closed-trades">{{
          _summary.closedTrades
        }}</strong>
      </span>
      <span>
        Win rate <strong class="numeric">{{ format(_summary.winRate, 1) }}%</strong>
      </span>
      <span v-if="_summary.profitFactor !== undefined">
        Profit factor <strong class="numeric">{{ format(_summary.profitFactor) }}</strong>
      </span>
      <span v-if="_summary.maxDrawdown !== undefined">
        Max drawdown <strong class="numeric">{{ format(_summary.maxDrawdown) }}</strong>
      </span>
      <span v-if="_open">
        Open position
        <strong class="numeric">
          {{ _open.size > 0 ? "Long" : "Short" }} {{ format(Math.abs(_open.size), 4) }} @
          {{ format(_open.avgPrice) }}
        </strong>
      </span>
    </div>
    <div ref="container" data-testid="tester-equity" />
    <div class="max-h-44 overflow-auto">
      <table class="w-full text-left text-[12px]">
        <thead>
          <tr class="text-muted">
            <th class="py-0.5 pr-2 font-medium">Entry</th>
            <th class="py-0.5 pr-2 font-medium">Side</th>
            <th class="py-0.5 pr-2 font-medium">Entry price</th>
            <th class="py-0.5 pr-2 font-medium">Exit</th>
            <th class="py-0.5 pr-2 font-medium">Exit price</th>
            <th class="py-0.5 pr-2 font-medium">Qty</th>
            <th class="py-0.5 font-medium">P&amp;L</th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="trade in _shownTrades"
            :key="`${trade.entryTimeMs}-${trade.exitTimeMs}-${trade.id}`"
            class="border-t border-border"
          >
            <td class="numeric py-0.5 pr-2">{{ formatTime(trade.entryTimeMs) }}</td>
            <td
              class="py-0.5 pr-2"
              :class="trade.direction === 'long' ? 'text-long' : 'text-short'"
            >
              {{ trade.direction === "long" ? "Long" : "Short" }}
              <span v-if="trade.entryId" class="text-muted">({{ trade.entryId }})</span>
            </td>
            <td class="numeric py-0.5 pr-2">{{ format(trade.entryPrice) }}</td>
            <td class="numeric py-0.5 pr-2">{{ formatTime(trade.exitTimeMs) }}</td>
            <td class="numeric py-0.5 pr-2">{{ format(trade.exitPrice) }}</td>
            <td class="numeric py-0.5 pr-2">{{ format(trade.qty, 4) }}</td>
            <td class="numeric py-0.5" :class="trade.pnl >= 0 ? 'text-long' : 'text-short'">
              {{ format(trade.pnl) }}
            </td>
          </tr>
        </tbody>
      </table>
      <p v-if="_trades.length > MAX_TRADE_ROWS" class="pt-1 text-[11px] text-muted">
        Showing the last {{ MAX_TRADE_ROWS }} of {{ _trades.length }} trades.
      </p>
      <p v-if="_trades.length === 0" class="text-[12px] text-muted">
        No closed trades on these bars.
      </p>
    </div>
  </section>
</template>
