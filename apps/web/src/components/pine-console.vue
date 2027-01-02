<script setup lang="ts">
import { PhCaretDown, PhCaretUp, PhEraser, PhTerminalWindow } from '@phosphor-icons/vue'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import { type PineConsoleEntry } from '../pine/pine-console-entry.interface.js'
import { type PineConsoleModel } from '../pine/pine-console-model.interface.js'
import { formatIsoMinute } from '../utils/format/time-format'

interface Props {
  model: PineConsoleModel
  logsTotal: number
  logsCapped: boolean
  logsCap: number
  open: boolean
}

const props = defineProps<Props>()

const emit = defineEmits<{ 'update:open': [open: boolean]; jump: [line: number] }>()

const { t } = useI18n()

const MIN_HEIGHT_PX = 80
const MAX_HEIGHT_PX = 420
const _heightPx = ref(160)

// Clearing empties the panel, not the run: the entries stay on the
// result, so the next run (a new model) refills the console and the
// clear is forgotten. Within one model the clear simply hides rows.
const _cleared = ref(false)
watch(
  () => props.model,
  () => {
    _cleared.value = false
  },
)

const _visibleEntries = computed(() => (_cleared.value ? [] : props.model.entries))

function onToggle(): void {
  emit('update:open', !props.open)
}

function onClear(): void {
  _cleared.value = true
}

function onJump(entry: PineConsoleEntry): void {
  if (entry.line !== undefined) {
    emit('jump', entry.line)
  }
}

// The handle drags the panel's height between the two bounds; the
// drag state lives on the window so a pointer that leaves the thin
// handle mid-drag does not strand the resize.
let _dragStartY = 0
let _dragStartHeight = 0

function onResizeMove(event: PointerEvent): void {
  const next = _dragStartHeight + (_dragStartY - event.clientY)
  _heightPx.value = Math.min(MAX_HEIGHT_PX, Math.max(MIN_HEIGHT_PX, next))
}

function onResizeEnd(): void {
  window.removeEventListener('pointermove', onResizeMove)
  window.removeEventListener('pointerup', onResizeEnd)
}

function onResizeStart(event: PointerEvent): void {
  _dragStartY = event.clientY
  _dragStartHeight = _heightPx.value
  window.addEventListener('pointermove', onResizeMove)
  window.addEventListener('pointerup', onResizeEnd)
}

function levelClass(entry: PineConsoleEntry): string {
  if (entry.level === 'error') {
    return 'text-danger'
  }
  if (entry.level === 'warning') {
    return 'console-warning'
  }
  return 'text-fg'
}
</script>

<template>
  <!-- The console is the bottom strip of the editor panel, not a
       card of its own: the panel owns the border and radius, this
       strip owns only the seam line above it. The header strip is
       the toggle (TradingView's Pine editor pattern) — collapsed,
       the strip alone is what the console costs the code area. -->
  <section class="flex flex-col border-t border-border bg-surface" data-testid="pine-console">
    <div class="flex h-[30px] items-center gap-1 px-2">
      <button
        type="button"
        class="flex h-full min-w-0 flex-1 items-center gap-1.5 text-left text-label text-muted outline-none hover:text-fg focus-visible:ring-1 focus-visible:ring-accent"
        data-testid="console-toggle"
        :aria-expanded="props.open"
        @click="onToggle"
      >
        <PhTerminalWindow :size="14" aria-hidden="true" class="shrink-0" />
        <span class="shrink-0 font-medium text-fg">{{ t('pine.console.title') }}</span>
        <span
          v-if="props.model.errorCount > 0"
          class="numeric rounded bg-surface-muted px-1.5 py-0.5 text-caption text-danger"
          data-testid="console-error-badge"
        >
          {{ t('pine.editor.errors', props.model.errorCount) }}
        </span>
        <span
          v-if="props.model.warningCount > 0"
          class="console-warning numeric rounded bg-surface-muted px-1.5 py-0.5 text-caption"
          data-testid="console-warning-badge"
        >
          {{ t('pine.editor.warnings', props.model.warningCount) }}
        </span>
        <span class="flex-1" />
        <component
          :is="props.open ? PhCaretUp : PhCaretDown"
          :size="12"
          aria-hidden="true"
          class="shrink-0"
        />
      </button>
      <button
        v-if="props.open"
        type="button"
        class="flex h-6 w-6 shrink-0 items-center justify-center rounded text-muted hover:bg-surface-muted hover:text-fg disabled:opacity-40"
        :title="t('pine.console.clear')"
        :aria-label="t('pine.console.clear')"
        data-testid="console-clear"
        :disabled="_visibleEntries.length === 0"
        @click="onClear"
      >
        <PhEraser :size="13" aria-hidden="true" />
      </button>
    </div>
    <template v-if="props.open">
      <div
        class="mx-1.5 h-1.5 shrink-0 cursor-ns-resize rounded bg-surface-muted hover:bg-accent"
        role="separator"
        aria-orientation="horizontal"
        :aria-label="t('pine.console.resize')"
        data-testid="console-resize"
        @pointerdown="onResizeStart"
      />
      <div
        class="overflow-y-auto px-1.5 py-1"
        :style="{ height: `${_heightPx}px` }"
        data-testid="console-body"
      >
        <p
          v-if="_visibleEntries.length === 0"
          class="px-1 py-1 text-label text-muted"
          data-testid="console-empty"
        >
          {{ t('pine.console.empty') }}
        </p>
        <template v-else>
          <component
            :is="entry.line !== undefined ? 'button' : 'div'"
            v-for="(entry, index) in _visibleEntries"
            :key="index"
            :type="entry.line !== undefined ? 'button' : undefined"
            class="flex w-full items-baseline gap-1.5 rounded px-1 py-0.5 text-left font-mono text-label leading-snug"
            :class="[levelClass(entry), entry.line !== undefined ? 'hover:bg-surface-muted' : '']"
            :data-testid="`console-entry-${index}`"
            @click="onJump(entry)"
          >
            <span
              v-if="entry.kind === 'runtime'"
              class="shrink-0 text-caption tracking-label uppercase opacity-80"
            >
              {{ t('pine.console.runtimeTag') }}
            </span>
            <span v-if="entry.line !== undefined" class="numeric shrink-0 text-muted">
              {{ t('pine.editor.lineLabel', { line: entry.line })
              }}{{ entry.col !== undefined ? `:${entry.col + 1}` : '' }}
            </span>
            <span v-else-if="entry.bar !== undefined" class="numeric shrink-0 text-muted">
              {{ t('pine.console.barLabel', { bar: entry.bar })
              }}{{ entry.timeMs !== undefined ? ` · ${formatIsoMinute(entry.timeMs)}` : '' }}
            </span>
            <span class="min-w-0 break-words whitespace-pre-wrap">{{ entry.message }}</span>
          </component>
          <p v-if="props.model.truncated > 0" class="px-1 py-0.5 text-label text-muted">
            {{ t('pine.console.truncated', { count: props.model.truncated }) }}
          </p>
          <p v-if="props.logsCapped" class="px-1 py-0.5 text-label text-muted">
            {{ t('pine.console.logsCapped', { max: props.logsCap, total: props.logsTotal }) }}
          </p>
        </template>
      </div>
    </template>
  </section>
</template>

<style scoped>
/* Amber is the one console colour beside the danger token -- errors
   red, warnings amber, everything else in the normal text colours.
   The warning token carries the theme split (Mocha yellow on dark,
   a darkened amber on light), so the rule just names the token. */
.console-warning {
  color: var(--color-warning);
}
</style>
