<script setup lang="ts">
import { PhArrowLineRight, PhFlag, PhPlay, PhSkipForward, PhStop } from '@phosphor-icons/vue'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import { type PineDebugHaltView } from '@dachart/shared/pine-debug-halt-view.interface.js'
import { type PineErrorView } from '@dachart/shared/pine-error-view.interface.js'
import { type PineDebugStatus } from '../stores/pine-debug-status.type'
import { formatIsoMinute } from '../utils/format/time-format'
import AppButton from './app-button.vue'

interface Props {
  status: PineDebugStatus
  halt: PineDebugHaltView | undefined
  errors: readonly PineErrorView[]
  barCount: number
  breakpointCount: number
}

const props = defineProps<Props>()

const { t } = useI18n()

const emit = defineEmits<{
  start: []
  continue: []
  step: []
  runToBar: [bar: number]
  stop: []
}>()

const _targetBar = ref(0)

const _busy = computed(() => props.status === 'running')
const _hasHalt = computed(() => props.halt !== undefined)
const _canStep = computed(() => _hasHalt.value && (props.halt?.bar ?? 0) + 1 < props.barCount)
const _canRunToBar = computed(() => _targetBar.value >= 0 && _targetBar.value < props.barCount)

const _haltLabel = computed(() => {
  const halt = props.halt
  if (!halt) {
    return ''
  }
  return halt.line !== null
    ? t('pine.debugger.haltMidBar', { bar: halt.bar, line: halt.line })
    : t('pine.debugger.haltEndBar', { bar: halt.bar })
})

function formatValue(value: number | string | boolean | null): string {
  if (value === null) {
    return 'na'
  }
  if (typeof value === 'number') {
    if (Number.isInteger(value)) {
      return String(value)
    }
    return String(Number(value.toFixed(6)))
  }
  // Long strings (an array local serialises to its full contents) would
  // flood the row; the cell's title keeps the complete value available.
  if (typeof value === 'string' && value.length > 100) {
    return `${value.slice(0, 100)}…`
  }
  return String(value)
}

function formatTime(timeMs: number): string {
  return `${formatIsoMinute(timeMs)} UTC`
}

function onRunToBar(): void {
  if (_canRunToBar.value) {
    emit('runToBar', Math.floor(_targetBar.value))
  }
}
</script>

<template>
  <section
    class="flex flex-col gap-2 rounded-[var(--radius-card)] border border-border bg-surface-muted p-2"
    data-testid="pine-debugger"
  >
    <div class="flex flex-wrap items-center gap-1.5">
      <span class="text-label font-medium text-fg">{{ t('pine.debugger.title') }}</span>
      <span class="text-caption text-muted">
        {{ t('pine.debugger.runToPointNote') }}
      </span>
      <span class="flex-1" />
      <span v-if="props.status === 'running'" class="text-caption text-muted">{{
        t('pine.debugger.running')
      }}</span>
      <span
        v-else-if="props.status === 'halted'"
        class="text-caption text-accent"
        data-testid="debug-status"
      >
        {{ t('pine.debugger.halted') }}
      </span>
      <span
        v-else-if="props.status === 'done'"
        class="text-caption text-muted"
        data-testid="debug-status"
      >
        {{ t('pine.debugger.finishedNoHit') }}
      </span>
    </div>

    <div class="flex flex-wrap items-center gap-1.5">
      <AppButton
        :icon="PhPlay"
        :label="t('pine.debugger.start')"
        variant="primary"
        :disabled="_busy || props.barCount === 0"
        testid="debug-start"
        @click="emit('start')"
      />
      <AppButton
        :icon="PhSkipForward"
        :label="t('pine.debugger.continue')"
        :disabled="_busy || !_hasHalt || props.breakpointCount === 0"
        testid="debug-continue"
        @click="emit('continue')"
      />
      <AppButton
        :icon="PhArrowLineRight"
        :label="t('pine.debugger.stepBar')"
        :disabled="_busy || !_canStep"
        testid="debug-step"
        @click="emit('step')"
      />
      <span class="mx-1 h-5 w-px bg-border" aria-hidden="true" />
      <label class="flex items-center gap-1 text-label text-muted">
        {{ t('pine.debugger.bar') }}
        <input
          v-model.number="_targetBar"
          type="number"
          min="0"
          :max="Math.max(0, props.barCount - 1)"
          class="numeric w-20 rounded-md border border-border bg-surface px-1.5 py-1.5 text-body text-fg"
          data-testid="debug-target-bar"
          :aria-label="t('pine.debugger.targetBarLabel')"
        />
      </label>
      <AppButton
        :icon="PhFlag"
        :label="t('pine.debugger.runToBar')"
        :disabled="_busy || !_canRunToBar"
        testid="debug-run-to-bar"
        @click="onRunToBar"
      />
      <AppButton
        :icon="PhStop"
        :label="t('pine.debugger.stop')"
        variant="ghost"
        :disabled="_busy || props.status === 'idle'"
        testid="debug-stop"
        @click="emit('stop')"
      />
      <span class="text-caption text-muted">
        {{ t('pine.debugger.breakpointCount', props.breakpointCount) }} ·
        {{ t('pine.debugger.barCount', props.barCount) }}
      </span>
    </div>

    <div v-if="props.errors.length > 0" class="flex flex-col gap-0.5" data-testid="debug-errors">
      <p v-for="(error, index) in props.errors" :key="index" class="text-label text-danger">
        <span v-if="error.line !== undefined" class="numeric">
          {{ t('pine.editor.lineLabel', { line: error.line })
          }}{{ error.col !== undefined ? `:${error.col + 1}` : '' }} —
        </span>
        {{ error.message }}
      </p>
    </div>

    <template v-if="props.halt">
      <p class="text-label text-fg" data-testid="debug-halt-info">
        {{ _haltLabel }}
        <span class="text-muted">
          · {{ formatTime(props.halt.candle.time) }} · O {{ formatValue(props.halt.candle.open) }} H
          {{ formatValue(props.halt.candle.high) }} L {{ formatValue(props.halt.candle.low) }} C
          {{ formatValue(props.halt.candle.close) }}
        </span>
      </p>
      <div class="max-h-56 overflow-auto rounded-md border border-border bg-surface">
        <table class="w-full text-label" data-testid="debug-variables">
          <thead>
            <tr class="border-b border-border text-left text-muted">
              <th class="px-2 py-1 font-medium">{{ t('pine.debugger.variable') }}</th>
              <th class="px-2 py-1 text-right font-medium">{{ t('pine.debugger.valueAtHalt') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="variable in props.halt.variables"
              :key="variable.name"
              class="border-b border-border/50 last:border-0"
              :data-testid="`debug-var-${variable.name}`"
            >
              <!-- break-all: an unbreakable name must wrap, never widen
                   the table and push the value column out of view. -->
              <td class="break-all px-2 py-1 font-mono text-fg">{{ variable.name }}</td>
              <td
                class="numeric px-2 py-1 text-right"
                :class="variable.value === null ? 'text-muted' : 'text-fg'"
                :title="typeof variable.value === 'string' ? variable.value : undefined"
              >
                {{ formatValue(variable.value) }}
              </td>
            </tr>
            <tr v-if="props.halt.variables.length === 0">
              <td class="px-2 py-1 text-muted" colspan="2">
                {{ t('pine.debugger.noVariables') }}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </template>
  </section>
</template>
