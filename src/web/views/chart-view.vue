<script setup lang="ts">
// Phase 1 chart view: two panels -- BTCUSDT streaming live (1m) and AAPL
// daily history. Full layouts, panes, watchlist and symbol search are Phase 2.

import { computed, onMounted, onUnmounted } from "vue";

import CandleChart from "../components/candle-chart.vue";
import { useAuthStore } from "../stores/auth-store";
import { useMarketStore } from "../stores/market-store";

const auth = useAuthStore();
const market = useMarketStore();

const _btcLast = computed(() => {
  const live = market.liveCandle;
  if (live) {
    return live;
  }
  return market.cryptoCandles[market.cryptoCandles.length - 1];
});

const _aaplLast = computed(() => market.stockCandles[market.stockCandles.length - 1]);

onMounted(() => {
  const token = auth.accessToken;
  if (token === undefined) {
    return;
  }
  void market.loadCrypto(token);
  void market.loadStock(token);
  market.connectStream(token);
});

onUnmounted(() => {
  market.disconnectStream();
});

function onLogout(): void {
  market.disconnectStream();
  auth.logout();
}
</script>

<template>
  <main class="workstation">
    <header class="topbar">
      <span class="brand">DaChart</span>
      <span class="spacer" />
      <span class="user">{{ auth.user?.email }}</span>
      <button data-testid="logout" @click="onLogout">Sign out</button>
    </header>

    <p v-if="market.error" class="error" data-testid="market-error">{{ market.error }}</p>

    <section class="panel">
      <header class="panel-head">
        <h2>BTCUSDT <span class="tf">1m · Bybit</span></h2>
        <span class="stream" :data-state="market.streamState">
          {{ market.streamState === "live" ? "LIVE" : market.streamState }}
        </span>
        <span class="spacer" />
        <span v-if="_btcLast" class="numeric last">{{ _btcLast.close.toFixed(1) }}</span>
        <span class="count numeric">{{ market.cryptoCandles.length }} bars</span>
      </header>
      <CandleChart :candles="market.cryptoCandles" :live-candle="market.liveCandle" :height="340" />
    </section>

    <section class="panel">
      <header class="panel-head">
        <h2>AAPL <span class="tf">1d · Yahoo</span></h2>
        <span class="spacer" />
        <span v-if="_aaplLast" class="numeric last">{{ _aaplLast.close.toFixed(2) }}</span>
        <span class="count numeric">{{ market.stockCandles.length }} bars</span>
      </header>
      <CandleChart :candles="market.stockCandles" :height="280" />
    </section>
  </main>
</template>

<style scoped>
.workstation {
  display: flex;
  flex-direction: column;
  gap: calc(var(--spacing-unit) * 2);
  padding: calc(var(--spacing-unit) * 2);
  max-width: 1200px;
  margin: 0 auto;
}

.topbar {
  display: flex;
  align-items: center;
  gap: calc(var(--spacing-unit) * 2);
}

.brand {
  font-size: 20px;
  font-weight: 700;
  letter-spacing: 0.02em;
}

.spacer {
  flex: 1;
}

.user {
  color: var(--color-muted);
}

.topbar button {
  background: var(--color-surface-muted);
  border: 1px solid var(--color-border);
  border-radius: 6px;
  color: var(--color-text);
  padding: var(--spacing-unit) calc(var(--spacing-unit) * 1.5);
}

.panel {
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-card);
  padding: calc(var(--spacing-unit) * 2);
  display: flex;
  flex-direction: column;
  gap: var(--spacing-unit);
}

.panel-head {
  display: flex;
  align-items: baseline;
  gap: calc(var(--spacing-unit) * 2);
}

.panel-head h2 {
  margin: 0;
  font-size: 16px;
}

.tf {
  color: var(--color-muted);
  font-weight: 400;
  font-size: 13px;
}

.stream {
  font-size: 12px;
  letter-spacing: 0.08em;
  color: var(--color-muted);
}

.stream[data-state="live"] {
  color: var(--color-long);
}

.last {
  font-size: 16px;
}

.count {
  color: var(--color-muted);
  font-size: 13px;
}

.error {
  color: var(--color-danger);
  margin: 0;
}
</style>
