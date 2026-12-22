<script setup lang="ts">
// The chart workspace: top bar, layout bar, the pane grid and the watchlist.
// On mount it loads the account's layout + watchlist from the API (so a
// reload restores them), opens the live stream and keeps the socket's
// subscriptions aligned with the panes on screen.

import { PhSignOut } from "@phosphor-icons/vue";
import { computed, onMounted, onUnmounted, ref, watch } from "vue";

import type { SymbolRef } from "../../shared/candle.js";
import { gridColumns } from "../../shared/layout.js";
import AppButton from "../components/app-button.vue";
import ChartPane from "../components/chart-pane.vue";
import LayoutBar from "../components/layout-bar.vue";
import WatchlistPanel from "../components/watchlist-panel.vue";
import { useAuthStore } from "../stores/auth-store";
import { useLayoutStore } from "../stores/layout-store";
import { useMarketStore } from "../stores/market-store";
import { useWatchlistStore } from "../stores/watchlist-store";

const auth = useAuthStore();
const layout = useLayoutStore();
const market = useMarketStore();
const watchlist = useWatchlistStore();

const _activePane = ref(0);

const _gridStyle = computed(() => ({
  gridTemplateColumns: `repeat(${gridColumns(layout.panes.length)}, minmax(0, 1fr))`,
}));

const _firstError = computed(() => market.error ?? layout.error ?? watchlist.error);

onMounted(async () => {
  const token = auth.accessToken;
  if (!token) {
    return;
  }
  await Promise.all([layout.load(token), watchlist.load(token)]);
  market.connectStream(token);
  market.syncStreams(layout.panes);
});

watch(
  () => layout.panes,
  (panes) => {
    market.syncStreams(panes);
    if (_activePane.value >= panes.length) {
      _activePane.value = 0;
    }
  },
  { deep: true },
);

onUnmounted(() => {
  market.disconnectStream();
});

function onWatchlistLoad(ref: SymbolRef): void {
  layout.updatePane(_activePane.value, { symbolId: ref.symbolId, source: ref.source });
}

function signOut(): void {
  market.disconnectStream();
  auth.logout();
}
</script>

<template>
  <main class="mx-auto flex min-h-screen w-full max-w-[1600px] flex-col gap-2 p-2">
    <header class="flex items-center gap-2 px-1 py-1">
      <h1 class="text-base font-semibold tracking-tight">DaChart</h1>
      <span class="text-xs text-muted">{{ auth.user?.email }}</span>
      <span class="flex-1" />
      <AppButton :icon="PhSignOut" label="Sign out" testid="sign-out" @click="signOut" />
    </header>
    <LayoutBar />
    <p v-if="_firstError" class="px-1 text-sm text-danger" role="alert">
      {{ _firstError }}
    </p>
    <div class="flex items-start gap-2">
      <div class="grid flex-1 gap-2" :style="_gridStyle">
        <ChartPane
          v-for="(pane, index) in layout.panes"
          :key="index"
          :index="index"
          :pane="pane"
          :removable="layout.panes.length > 1"
          @activate="_activePane = index"
        />
      </div>
      <WatchlistPanel @load="onWatchlistLoad" />
    </div>
  </main>
</template>
