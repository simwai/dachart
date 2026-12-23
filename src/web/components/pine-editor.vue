<script setup lang="ts">
// The Pine editor panel (bottom of the workspace, TradingView grammar):
// script picker + name, the code editor, the generated inputs form, the
// error list, and a status bar carrying the editor-theme picker (Simon's
// Option A: theme name bottom-right, click opens the picker; the same
// setting lives in the app's Settings and restyles only this editor).
//
// Runs execute in the Pine worker against the ACTIVE pane's candles,
// closed bars only: a bar whose close time is still in the future is the
// forming bar and is dropped before the run (house closed-candle rule).

import {
  PhBug,
  PhFilePlus,
  PhFloppyDisk,
  PhPalette,
  PhPlay,
  PhSlidersHorizontal,
  PhTrash,
  PhWarningCircle,
} from "@phosphor-icons/vue";
import { computed, onUnmounted, ref, watch } from "vue";

import { timeframeMs } from "../../shared/candle.js";
import {
  MAX_SCRIPT_DRAWINGS,
  PINE_PROTOCOL_VERSION,
  toPineTimeframe,
  type PineDebugRequest,
  type PineInputValue,
  type PineRunRequest,
} from "../../shared/pine.js";
import { EDITOR_THEMES } from "../pine/editor-themes";
import { SAMPLE_SCRIPTS } from "../pine/sample-scripts";
import { useAuthStore } from "../stores/auth-store";
import { useLayoutStore } from "../stores/layout-store";
import { useMarketStore } from "../stores/market-store";
import { usePineStore } from "../stores/pine-store";
import { useSettingsStore } from "../stores/settings-store";
import AppButton from "./app-button.vue";
import CodeEditor from "./code-editor.vue";
import PineDebugger from "./pine-debugger.vue";
import ScriptInputs from "./script-inputs.vue";

const auth = useAuthStore();
const layout = useLayoutStore();
const market = useMarketStore();
const pine = usePineStore();
const settings = useSettingsStore();

const _editor = ref<InstanceType<typeof CodeEditor> | undefined>(undefined);
const _cursorLine = ref(1);
const _cursorCol = ref(1);
const _inputsOpen = ref(false);
const _themeOpen = ref(false);
const _debugOpen = ref(false);
let _rerunTimer: ReturnType<typeof setTimeout> | undefined;

const _result = computed(() => pine.result);
const _errors = computed(() => _result.value?.errors ?? []);
const _errorCount = computed(() => _errors.value.filter((e) => e.severity === "error").length);
const _warningCount = computed(() => _errors.value.filter((e) => e.severity === "warning").length);

const _targetPaneState = computed(() => {
  const index = pine.targetPane >= 0 ? pine.targetPane : 0;
  return layout.panes[index];
});

const _runLabel = computed(() => {
  const pane = _targetPaneState.value;
  return pane ? `${pane.symbolId} · ${pane.timeframe}` : "no pane";
});

const _pickerValue = computed(() => (pine.activeId !== undefined ? String(pine.activeId) : ""));

function onPicker(event: Event): void {
  const value = (event.target as HTMLSelectElement).value;
  if (value.startsWith("sample:")) {
    const sample = SAMPLE_SCRIPTS.find((entry) => entry.id === value.slice("sample:".length));
    if (sample) {
      pine.newDraft(sample.source, sample.name);
    }
    return;
  }
  if (value === "new") {
    pine.newDraft();
    return;
  }
  const id = Number(value);
  if (Number.isInteger(id)) {
    pine.selectScript(id);
  }
}

function onName(event: Event): void {
  pine.setName((event.target as HTMLInputElement).value);
}

async function onSave(): Promise<void> {
  const token = auth.accessToken;
  if (token) {
    await pine.save(token);
  }
}

async function onRemove(): Promise<void> {
  const token = auth.accessToken;
  if (token) {
    await pine.remove(token);
  }
}

function scheduleRun(): void {
  if (_rerunTimer) {
    clearTimeout(_rerunTimer);
  }
  _rerunTimer = setTimeout(() => {
    void runNow();
  }, 450);
}

/**
 * Assemble the run request for the targeted pane (closed candles only:
 * the bar that is still forming never reaches the engine). Shared by
 * the normal run and every debug action, so the debugger always runs
 * exactly what a normal run would.
 */
function buildRequest(): { paneIndex: number; request: PineRunRequest } | undefined {
  const paneIndex = pine.targetPane >= 0 ? pine.targetPane : 0;
  const pane = layout.panes[paneIndex];
  if (!pane) {
    return undefined;
  }
  const pineTimeframe = toPineTimeframe(pane.timeframe);
  if (!pineTimeframe) {
    return undefined;
  }
  const barMs = timeframeMs(pane.timeframe) ?? 0;
  const now = Date.now();
  const candles = market
    .seriesFor(pane)
    .filter((candle) => candle.timeMs + barMs <= now)
    .map((candle) => ({
      time: candle.timeMs,
      open: candle.open,
      high: candle.high,
      low: candle.low,
      close: candle.close,
      volume: candle.volume,
    }));
  return {
    paneIndex,
    request: {
      protocolVersion: PINE_PROTOCOL_VERSION,
      source: pine.source,
      symbol: pane.symbolId,
      timeframe: pineTimeframe,
      candles,
      inputs: pine.overridesFor(pine.inputs),
    },
  };
}

async function runNow(): Promise<void> {
  const built = buildRequest();
  if (!built) {
    return;
  }
  pine.setTargetPane(built.paneIndex);
  pine.markRunPane(built.paneIndex);
  await pine.run(built.request);
}

// --- Debugger (Phase 4): every action is a fresh run-to-point. ---

const _debugBarCount = computed(() => buildRequest()?.request.candles.length ?? 0);
const _debugErrors = computed(() => pine.debugResult?.errors ?? []);

async function dispatchDebug(
  partial: Omit<PineDebugRequest, "run" | "breakpoints">,
  withBreakpoints = true,
): Promise<void> {
  const built = buildRequest();
  if (!built) {
    return;
  }
  pine.setTargetPane(built.paneIndex);
  await pine.debug(
    {
      run: built.request,
      breakpoints: withBreakpoints ? pine.breakpoints : [],
      ...partial,
    },
    built.paneIndex,
  );
}

function onDebugStart(): void {
  if (pine.breakpoints.length > 0) {
    void dispatchDebug({ mode: "breakpoint", skipHits: 0 });
  } else {
    void dispatchDebug({ mode: "bar", targetBar: 0 });
  }
}

function onDebugContinue(): void {
  const halt = pine.debugHalt;
  if (!halt) {
    return;
  }
  // Continue from the halt's cursor: hits before its bar are ignored,
  // and the hits already consumed on its bar are passed over.
  void dispatchDebug({ mode: "breakpoint", fromBar: halt.bar, skipHits: halt.hitsOnBar });
}

function onDebugStep(): void {
  const halt = pine.debugHalt;
  if (!halt) {
    return;
  }
  // Step advances exactly one bar boundary from the halt point, with
  // breakpoints disarmed: mid-bar halt -> end of the same bar (a
  // breakpoint on that bar would otherwise re-halt at the same point),
  // end-of-bar halt -> end of the next bar.
  void dispatchDebug({ mode: "bar", targetBar: halt.midBar ? halt.bar : halt.bar + 1 }, false);
}

function onDebugRunToBar(bar: number): void {
  void dispatchDebug({ mode: "bar", targetBar: bar });
}

// A halt on a line scrolls it into view in the editor.
watch(
  () => pine.debugHalt,
  (halt) => {
    if (halt?.line != null) {
      _editor.value?.scrollToLine(halt.line);
    }
  },
);

function onInputChange(id: string, value: PineInputValue): void {
  pine.setInputValue(id, value);
  if (pine.status === "done" || pine.status === "failed") {
    scheduleRun();
  }
}

function onCursor(line: number, col: number): void {
  _cursorLine.value = line;
  _cursorCol.value = col;
}

function jumpToError(line: number | undefined): void {
  if (line !== undefined) {
    _editor.value?.scrollToLine(line);
  }
}

// Re-run on symbol/timeframe change of the targeted pane (a run is only
// re-issued once the script has been run at least once).
watch(
  () => {
    const pane = _targetPaneState.value;
    return pane ? `${pane.source}|${pane.symbolId}|${pane.timeframe}` : "";
  },
  () => {
    if (pine.status === "done" || pine.status === "failed") {
      scheduleRun();
    }
  },
);

onUnmounted(() => {
  if (_rerunTimer) {
    clearTimeout(_rerunTimer);
  }
});
</script>

<template>
  <section
    class="flex flex-col gap-2 rounded-[var(--radius-card)] border border-border bg-surface p-2"
    data-testid="pine-editor"
  >
    <header class="flex flex-wrap items-center gap-1.5">
      <select
        class="rounded-md border border-border bg-surface-muted px-1.5 py-1.5 text-[13px] text-fg"
        :value="_pickerValue"
        data-testid="script-picker"
        aria-label="Open script"
        @change="onPicker"
      >
        <option value="" disabled>Open script…</option>
        <option value="new">New script</option>
        <optgroup v-if="pine.scripts.length > 0" label="Saved">
          <option v-for="script in pine.scripts" :key="script.id" :value="String(script.id)">
            {{ script.name }}
          </option>
        </optgroup>
        <optgroup label="Samples">
          <option v-for="sample in SAMPLE_SCRIPTS" :key="sample.id" :value="`sample:${sample.id}`">
            {{ sample.name }}
          </option>
        </optgroup>
      </select>
      <input
        type="text"
        class="w-52 rounded-md border border-border bg-surface-muted px-1.5 py-1.5 text-[13px] text-fg"
        :value="pine.name"
        data-testid="script-name"
        aria-label="Script name"
        @input="onName"
      />
      <AppButton
        :icon="PhFloppyDisk"
        label="Save"
        :disabled="!pine.dirty && pine.activeId !== undefined"
        testid="script-save"
        @click="onSave"
      />
      <AppButton
        v-if="pine.activeId !== undefined"
        :icon="PhTrash"
        tooltip="Delete script"
        variant="ghost"
        testid="script-delete"
        @click="onRemove"
      />
      <AppButton
        :icon="PhFilePlus"
        tooltip="New script"
        variant="ghost"
        testid="script-new"
        @click="pine.newDraft()"
      />
      <span class="flex-1" />
      <span v-if="_result?.meta" class="text-[12px] text-muted" data-testid="script-meta">
        {{ _result.meta.kind }} · {{ _result.meta.title }}
      </span>
      <AppButton
        :icon="PhSlidersHorizontal"
        label="Inputs"
        :active="_inputsOpen"
        :disabled="pine.inputs.length === 0"
        testid="inputs-toggle"
        @click="_inputsOpen = !_inputsOpen"
      />
      <AppButton
        :icon="PhBug"
        label="Debug"
        :active="_debugOpen"
        :disabled="pine.source.trim().length === 0"
        testid="debug-toggle"
        @click="_debugOpen = !_debugOpen"
      />
      <AppButton
        :icon="PhPlay"
        :label="pine.status === 'running' ? 'Running…' : 'Run'"
        variant="primary"
        :disabled="pine.status === 'running' || pine.source.trim().length === 0"
        testid="script-run"
        @click="runNow"
      />
    </header>

    <div class="flex items-start gap-2">
      <div class="min-w-0 flex-1">
        <CodeEditor
          ref="_editor"
          :model-value="pine.source"
          :theme="settings.editorTheme"
          :errors="_errors"
          :breakpoints="pine.breakpoints"
          :halt-line="pine.debugHalt?.line ?? undefined"
          :height="280"
          @update:model-value="pine.setSource"
          @cursor="onCursor"
          @toggle-breakpoint="pine.toggleBreakpoint"
        />
      </div>
      <div
        v-if="_inputsOpen && pine.inputs.length > 0"
        class="max-h-[280px] w-72 shrink-0 overflow-auto rounded-[var(--radius-card)] border border-border bg-surface-muted p-2"
      >
        <ScriptInputs :inputs="pine.inputs" :values="pine.inputValues" @change="onInputChange" />
      </div>
    </div>

    <PineDebugger
      v-if="_debugOpen"
      :status="pine.debugStatus"
      :halt="pine.debugHalt"
      :errors="_debugErrors"
      :bar-count="_debugBarCount"
      :breakpoint-count="pine.breakpoints.length"
      @start="onDebugStart"
      @continue="onDebugContinue"
      @step="onDebugStep"
      @run-to-bar="onDebugRunToBar"
      @stop="pine.stopDebug"
    />

    <div v-if="_errors.length > 0" class="flex flex-col gap-0.5" data-testid="script-errors">
      <button
        v-for="(error, index) in _errors"
        :key="index"
        type="button"
        class="flex items-center gap-1.5 rounded px-1 py-0.5 text-left text-[12px] hover:bg-surface-muted"
        :class="error.severity === 'error' ? 'text-danger' : 'text-muted'"
        :data-testid="`script-error-${index}`"
        @click="jumpToError(error.line)"
      >
        <PhWarningCircle :size="14" aria-hidden="true" />
        <span v-if="error.line !== undefined" class="numeric shrink-0">
          Line {{ error.line }}{{ error.col !== undefined ? `:${error.col + 1}` : "" }}
        </span>
        <span class="min-w-0 truncate" :title="error.message">{{ error.message }}</span>
      </button>
    </div>

    <p v-if="pine.error" class="text-[12px] text-danger" role="alert">{{ pine.error }}</p>
    <p v-if="_result?.drawingsCapped" class="text-[12px] text-muted" data-testid="drawings-capped">
      Drawings capped at {{ MAX_SCRIPT_DRAWINGS }} of {{ _result.drawingsTotal }} objects.
    </p>
    <p
      v-for="(warning, index) in _result?.warnings ?? []"
      :key="index"
      class="text-[12px] text-muted"
    >
      {{ warning }}
    </p>

    <footer class="flex items-center gap-3 text-[11px] text-muted">
      <span>
        Runs on <span class="text-fg">{{ _runLabel }}</span> (active pane, closed bars only)
      </span>
      <span v-if="_result" class="numeric">
        {{ _result.barsProcessed }} bars · {{ _result.elapsedMs }} ms
      </span>
      <span v-if="_errorCount > 0" class="text-danger">{{ _errorCount }} error(s)</span>
      <span v-if="_warningCount > 0">{{ _warningCount }} warning(s)</span>
      <span class="flex-1" />
      <span class="numeric">Ln {{ _cursorLine }}, Col {{ _cursorCol }}</span>
      <div class="relative">
        <AppButton
          :icon="PhPalette"
          :label="settings.editorTheme.label"
          variant="ghost"
          testid="theme-picker-button"
          @click="_themeOpen = !_themeOpen"
        />
        <div
          v-if="_themeOpen"
          class="absolute right-0 bottom-full z-10 mb-1 w-52 rounded-md border border-border bg-surface p-1 shadow-lg"
          data-testid="theme-picker"
        >
          <button
            v-for="theme in EDITOR_THEMES"
            :key="theme.id"
            type="button"
            class="flex w-full items-center gap-2 rounded px-1.5 py-1.5 text-left text-[13px] hover:bg-surface-muted"
            :class="theme.id === settings.editorThemeId ? 'text-accent' : 'text-fg'"
            :data-testid="`theme-option-${theme.id}`"
            @click="
              settings.setEditorTheme(theme.id);
              _themeOpen = false;
            "
          >
            <span class="flex gap-0.5" aria-hidden="true">
              <span
                class="h-3 w-3 rounded-full border border-border"
                :style="{ background: theme.tokens.keyword.color }"
              />
              <span
                class="h-3 w-3 rounded-full border border-border"
                :style="{ background: theme.tokens.string.color }"
              />
              <span
                class="h-3 w-3 rounded-full border border-border"
                :style="{ background: theme.tokens.number.color }"
              />
            </span>
            {{ theme.label }}
          </button>
        </div>
      </div>
    </footer>
  </section>
</template>
