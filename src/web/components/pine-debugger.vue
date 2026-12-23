<script setup lang="ts">
// The Pine debugger panel (Phase 4): run-to-point controls and the
// variable inspection view. The semantics are stated in the panel
// itself, because they are not a conventional debugger's: every action
// RE-RUNS the script from bar 0 to the target point (there is no
// paused process to resume), and a mid-bar halt shows values as of the
// last executed statement. Controls are icon buttons per the button
// rule; stepping and continuing are fresh runs under the hood.

import { PhArrowLineRight, PhFlag, PhPlay, PhSkipForward, PhStop } from "@phosphor-icons/vue";
import { computed, ref } from "vue";

import type { PineDebugHaltView, PineErrorView } from "../../shared/pine.js";
import type { PineDebugStatus } from "../stores/pine-store";
import AppButton from "./app-button.vue";

interface Props {
  status: PineDebugStatus;
  halt: PineDebugHaltView | undefined;
  errors: readonly PineErrorView[];
  /** Number of closed bars a debug run can target. */
  barCount: number;
  breakpointCount: number;
}

const props = defineProps<Props>();

const emit = defineEmits<{
  start: [];
  continue: [];
  step: [];
  runToBar: [bar: number];
  stop: [];
}>();

const _targetBar = ref(0);

const _busy = computed(() => props.status === "running");
const _hasHalt = computed(() => props.halt !== undefined);
const _canStep = computed(() => _hasHalt.value && (props.halt?.bar ?? 0) + 1 < props.barCount);
const _canRunToBar = computed(() => _targetBar.value >= 0 && _targetBar.value < props.barCount);

const _haltLabel = computed(() => {
  const halt = props.halt;
  if (!halt) {
    return "";
  }
  return halt.line !== null
    ? `Bar ${halt.bar} · line ${halt.line} (mid-bar, values as of the last executed statement)`
    : `Bar ${halt.bar} · end of bar`;
});

function formatValue(value: number | string | boolean | null): string {
  if (value === null) {
    return "na";
  }
  if (typeof value === "number") {
    if (Number.isInteger(value)) {
      return String(value);
    }
    return String(Number(value.toFixed(6)));
  }
  return String(value);
}

function formatTime(timeMs: number): string {
  return new Date(timeMs).toISOString().replace("T", " ").slice(0, 16) + " UTC";
}

function onRunToBar(): void {
  if (_canRunToBar.value) {
    emit("runToBar", Math.floor(_targetBar.value));
  }
}
</script>

<template>
  <section
    class="flex flex-col gap-2 rounded-[var(--radius-card)] border border-border bg-surface-muted p-2"
    data-testid="pine-debugger"
  >
    <div class="flex flex-wrap items-center gap-1.5">
      <span class="text-[12px] font-medium text-fg">Debugger</span>
      <span class="text-[11px] text-muted">
        run-to-point: every action re-runs from bar 0; nothing is paused live
      </span>
      <span class="flex-1" />
      <span v-if="props.status === 'running'" class="text-[11px] text-muted">running…</span>
      <span
        v-else-if="props.status === 'halted'"
        class="text-[11px] text-accent"
        data-testid="debug-status"
      >
        halted
      </span>
      <span
        v-else-if="props.status === 'done'"
        class="text-[11px] text-muted"
        data-testid="debug-status"
      >
        finished — no breakpoint hit
      </span>
    </div>

    <div class="flex flex-wrap items-center gap-1.5">
      <AppButton
        :icon="PhPlay"
        label="Start"
        variant="primary"
        :disabled="_busy || props.barCount === 0"
        testid="debug-start"
        @click="emit('start')"
      />
      <AppButton
        :icon="PhSkipForward"
        label="Continue"
        :disabled="_busy || !_hasHalt || props.breakpointCount === 0"
        testid="debug-continue"
        @click="emit('continue')"
      />
      <AppButton
        :icon="PhArrowLineRight"
        label="Step bar"
        :disabled="_busy || !_canStep"
        testid="debug-step"
        @click="emit('step')"
      />
      <span class="mx-1 h-5 w-px bg-border" aria-hidden="true" />
      <label class="flex items-center gap-1 text-[12px] text-muted">
        Bar
        <input
          v-model.number="_targetBar"
          type="number"
          min="0"
          :max="Math.max(0, props.barCount - 1)"
          class="numeric w-20 rounded-md border border-border bg-surface px-1.5 py-1.5 text-[13px] text-fg"
          data-testid="debug-target-bar"
          aria-label="Target bar index (0-based)"
        />
      </label>
      <AppButton
        :icon="PhFlag"
        label="Run to bar"
        :disabled="_busy || !_canRunToBar"
        testid="debug-run-to-bar"
        @click="onRunToBar"
      />
      <AppButton
        :icon="PhStop"
        label="Stop"
        variant="ghost"
        :disabled="_busy || props.status === 'idle'"
        testid="debug-stop"
        @click="emit('stop')"
      />
      <span class="text-[11px] text-muted">
        {{ props.breakpointCount }} breakpoint(s) · {{ props.barCount }} bars
      </span>
    </div>

    <div v-if="props.errors.length > 0" class="flex flex-col gap-0.5" data-testid="debug-errors">
      <p v-for="(error, index) in props.errors" :key="index" class="text-[12px] text-danger">
        <span v-if="error.line !== undefined" class="numeric">
          Line {{ error.line }}{{ error.col !== undefined ? `:${error.col + 1}` : "" }} —
        </span>
        {{ error.message }}
      </p>
    </div>

    <template v-if="props.halt">
      <p class="text-[12px] text-fg" data-testid="debug-halt-info">
        {{ _haltLabel }}
        <span class="text-muted">
          · {{ formatTime(props.halt.candle.time) }} · O {{ formatValue(props.halt.candle.open) }} H
          {{ formatValue(props.halt.candle.high) }} L {{ formatValue(props.halt.candle.low) }} C
          {{ formatValue(props.halt.candle.close) }}
        </span>
      </p>
      <div class="max-h-56 overflow-auto rounded-md border border-border bg-surface">
        <table class="w-full text-[12px]" data-testid="debug-variables">
          <thead>
            <tr class="border-b border-border text-left text-muted">
              <th class="px-2 py-1 font-medium">Variable</th>
              <th class="px-2 py-1 text-right font-medium">Value at halt</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="variable in props.halt.variables"
              :key="variable.name"
              class="border-b border-border/50 last:border-0"
              :data-testid="`debug-var-${variable.name}`"
            >
              <td class="px-2 py-1 font-mono text-fg">{{ variable.name }}</td>
              <td
                class="numeric px-2 py-1 text-right"
                :class="variable.value === null ? 'text-muted' : 'text-fg'"
              >
                {{ formatValue(variable.value) }}
              </td>
            </tr>
            <tr v-if="props.halt.variables.length === 0">
              <td class="px-2 py-1 text-muted" colspan="2">
                No named variables in scope at this point.
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </template>
  </section>
</template>
