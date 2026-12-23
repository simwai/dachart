<script setup lang="ts">
// The chart workspace: top bar, layout bar, the pane grid and the watchlist.
// On mount it loads the account's layout + watchlist from the API (so a
// reload restores them), opens the live stream and keeps the socket's
// subscriptions aligned with the panes on screen.

import { PhGearSix, PhSignOut } from "@phosphor-icons/vue";
import { computed, onMounted, onUnmounted, ref, watch } from "vue";

import type { SymbolRef } from "../../shared/candle.js";
import { gridColumns } from "../../shared/layout.js";
import AppButton from "../components/app-button.vue";
import ChartPane from "../components/chart-pane.vue";
import LayoutBar from "../components/layout-bar.vue";
import PineEditor from "../components/pine-editor.vue";
import WatchlistPanel from "../components/watchlist-panel.vue";
import { EDITOR_THEMES } from "../pine/editor-themes";
import { useAuthStore } from "../stores/auth-store";
import { useDrawingStore } from "../stores/drawing-store";
import { useLayoutStore } from "../stores/layout-store";
import { useMarketStore } from "../stores/market-store";
import { usePineStore } from "../stores/pine-store";
import { useSettingsStore } from "../stores/settings-store";
import { useWatchlistStore } from "../stores/watchlist-store";

const auth = useAuthStore();
const layout = useLayoutStore();
const drawing = useDrawingStore();
const market = useMarketStore();
const watchlist = useWatchlistStore();
const pine = usePineStore();
const settings = useSettingsStore();

const _activePane = ref(0);
const _settingsOpen = ref(false);

const _gridStyle = computed(() => ({
  gridTemplateColumns: `repeat(${gridColumns(layout.panes.length)}, minmax(0, 1fr))`,
}));

const _firstError = computed(
  () => market.error ?? layout.error ?? drawing.error ?? watchlist.error ?? pine.error,
);

onMounted(async () => {
  const token = auth.accessToken;
  if (!token) {
    return;
  }
  await Promise.all([layout.load(token), watchlist.load(token), pine.load(token)]);
  if (layout.activeId !== undefined) {
    await drawing.attachLayout(token, layout.activeId);
  }
  pine.setTargetPane(_activePane.value);
  market.connectStream(token);
  market.syncStreams(layout.panes);
});

// Drawings follow the active layout: a layout switch (or the first save
// of a fresh layout) attaches the drawing store to the new layout id.
watch(
  () => layout.activeId,
  (id) => {
    const token = auth.accessToken;
    if (token && id !== undefined && id !== drawing.layoutId) {
      void drawing.attachLayout(token, id);
    }
  },
);

watch(_activePane, (index) => {
  pine.setTargetPane(index);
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
      <div class="relative">
        <AppButton
          :icon="PhGearSix"
          label="Settings"
          testid="settings-button"
          @click="_settingsOpen = !_settingsOpen"
        />
        <div
          v-if="_settingsOpen"
          class="absolute right-0 z-10 mt-1 w-64 rounded-md border border-border bg-surface p-2 shadow-lg"
          data-testid="settings-panel"
        >
          <label class="flex flex-col gap-1 text-[13px]">
            <span class="text-muted">Pine editor theme</span>
            <select
              class="rounded-md border border-border bg-surface-muted px-1.5 py-1.5 text-[13px] text-fg"
              :value="settings.editorThemeId"
              data-testid="settings-editor-theme"
              aria-label="Pine editor theme"
              @change="settings.setEditorTheme(($event.target as HTMLSelectElement).value)"
            >
              <option v-for="theme in EDITOR_THEMES" :key="theme.id" :value="theme.id">
                {{ theme.label }}
              </option>
            </select>
          </label>
          <p class="pt-1.5 text-[11px] text-muted">
            Restyles the Pine editor only; the same setting sits in the editor's status bar.
          </p>
        </div>
      </div>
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
    <PineEditor />
  </main>
</template>
