<script setup lang="ts">
import {
  PhCaretDown,
  PhChartLine,
  PhCheck,
  PhCrosshair,
  PhInfo,
  PhShieldCheck,
  PhWarning,
} from '@phosphor-icons/vue'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import { FREE_PACK_SCRIPTS, SAMPLE_SCRIPTS } from '../pine/sample-scripts'
import { type FreePackScript } from '../pine/free-pack-script.interface.js'
import { type PackRiskNote } from '../pine/pack-risk-note.type.js'
import { scriptKindOf, type ScriptKind } from '../pine/script-kind'
import { usePineStore } from '../stores/pine-store'

interface Props {
  variant: 'compact' | 'full'
}

const props = defineProps<Props>()

const { t } = useI18n()

const pine = usePineStore()

const _open = ref(false)

// The trigger names the script that is open in the editor. Without a
// saved script in the buffer (new draft, sample, file opened from
// disk) it falls back to the placeholder, exactly as the native
// select did, and no list entry is marked: a draft has no saved
// entry, so marking one would claim a state the editor is not in.
const _label = computed(() =>
  pine.activeId !== undefined ? pine.name : t('pine.editor.openScriptPlaceholder'),
)

const _triggerClass = computed(() =>
  props.variant === 'compact'
    ? 'flex h-8 w-full items-center gap-1.5 rounded-md border border-border bg-surface-muted px-1.5 text-body text-fg'
    : 'flex min-h-9 max-w-64 items-center gap-1.5 rounded-md border border-border bg-surface-muted px-1.5 py-1.5 text-body text-fg',
)

function pickSaved(id: string): void {
  _open.value = false
  pine.selectScript(id)
}

function pickSample(id: string): void {
  _open.value = false
  const sample = [...SAMPLE_SCRIPTS, ...FREE_PACK_SCRIPTS].find((entry) => entry.id === id)
  if (sample) {
    pine.newDraft(sample.source, sample.name)
  }
}

function pickNew(): void {
  _open.value = false
  pine.newDraft()
}

// Kind marks come from each script's own declaration (script-kind).
// The built-in lists resolve once because their sources never
// change at runtime; saved scripts resolve per list state.
const sampleKinds = new Map(
  SAMPLE_SCRIPTS.map((entry) => [entry.id, scriptKindOf(entry.source)] as const),
)
const packKinds = new Map(
  FREE_PACK_SCRIPTS.map((entry) => [entry.id, scriptKindOf(entry.source)] as const),
)
const savedKinds = computed(
  () => new Map(pine.scripts.map((entry) => [entry.id, scriptKindOf(entry.source)] as const)),
)

function kindLabel(kind: ScriptKind | undefined): string {
  if (kind === 'strategy') {
    return t('pine.editor.kindStrategy')
  }
  if (kind === 'indicator') {
    return t('pine.editor.kindIndicator')
  }
  return ''
}

// The detail line under a pack entry: only the fields the entry's
// metadata actually carries, each with its label. An entry with no
// documented field says so instead of showing an empty line.
function packDetail(entry: FreePackScript): string {
  const rec = entry.recommendation
  const parts: string[] = []
  if (rec.symbols) {
    parts.push(`${t('pine.editor.recSymbols')}: ${rec.symbols}`)
  }
  if (rec.timeframes) {
    parts.push(`${t('pine.editor.recTimeframes')}: ${rec.timeframes}`)
  }
  if (rec.parameters) {
    parts.push(`${t('pine.editor.recParameters')}: ${rec.parameters}`)
  }
  return parts.length > 0 ? parts.join(' · ') : t('pine.editor.noRecommendation')
}

// The risk line under a pack entry: what the entry does with risk,
// stated on the row itself so nobody has to open the source to learn
// that an indicator places no orders or that a strategy has no stop.
function riskNoteText(note: PackRiskNote): string {
  if (note === 'indicator') {
    return t('pine.editor.riskNoteIndicator')
  }
  if (note === 'signal-indicator') {
    return t('pine.editor.riskNoteSignalIndicator')
  }
  if (note === 'no-hard-risk') {
    return t('pine.editor.riskNoteNoHardRisk')
  }
  if (note === 'example-risk') {
    return t('pine.editor.riskNoteExampleRisk')
  }
  return t('pine.editor.riskNoteHouseRisk')
}

function riskNoteWarns(note: PackRiskNote): boolean {
  return note === 'no-hard-risk' || note === 'example-risk'
}
</script>

<template>
  <div :class="props.variant === 'compact' ? 'relative min-w-0 flex-1' : 'relative min-w-0'">
    <button
      type="button"
      :class="_triggerClass"
      :aria-label="t('pine.editor.openScript')"
      aria-haspopup="menu"
      :aria-expanded="_open"
      data-testid="script-picker"
      @click="_open = !_open"
    >
      <span class="min-w-0 flex-1 truncate text-left">{{ _label }}</span>
      <PhCaretDown :size="14" class="shrink-0" aria-hidden="true" />
    </button>
    <template v-if="_open">
      <button
        type="button"
        class="fixed inset-0 z-40 h-full w-full cursor-default"
        :aria-label="t('pine.editor.closeScriptList')"
        data-testid="script-picker-backdrop"
        @click="_open = false"
      />
      <div
        class="absolute top-full left-0 z-50 mt-1 flex max-h-[60dvh] w-72 max-w-[calc(100vw-1rem)] flex-col gap-0.5 overflow-y-auto rounded-md border border-border bg-surface p-1 shadow-lg"
        data-testid="script-picker-menu"
        role="menu"
        :aria-label="t('pine.editor.openScript')"
      >
        <button
          type="button"
          class="script-picker-row"
          data-testid="script-picker-new"
          role="menuitem"
          @click="pickNew"
        >
          <span class="min-w-0 flex-1 truncate">{{ t('pine.editor.newScript') }}</span>
        </button>
        <template v-if="pine.scripts.length > 0">
          <p class="px-2 pt-2 pb-0.5 text-caption font-medium tracking-label text-muted uppercase">
            {{ t('pine.editor.savedGroup') }}
          </p>
          <button
            v-for="script in pine.scripts"
            :key="script.id"
            type="button"
            class="script-picker-row"
            :data-testid="`script-picker-item-${script.id}`"
            role="menuitem"
            @click="pickSaved(script.id)"
          >
            <PhCrosshair
              v-if="savedKinds.get(script.id) === 'strategy'"
              :size="15"
              class="shrink-0 text-muted"
              :title="kindLabel('strategy')"
              aria-hidden="true"
            />
            <PhChartLine
              v-else-if="savedKinds.get(script.id) === 'indicator'"
              :size="15"
              class="shrink-0 text-muted"
              :title="kindLabel('indicator')"
              aria-hidden="true"
            />
            <span class="min-w-0 flex-1 truncate">{{ script.name }}</span>
            <span v-if="savedKinds.get(script.id)" class="sr-only">
              {{ kindLabel(savedKinds.get(script.id)) }}
            </span>
            <PhCheck v-if="script.id === pine.activeId" :size="16" aria-hidden="true" />
          </button>
        </template>
        <p class="px-2 pt-2 pb-0.5 text-caption font-medium tracking-label text-muted uppercase">
          {{ t('pine.editor.samplesGroup') }}
        </p>
        <button
          v-for="sample in SAMPLE_SCRIPTS"
          :key="sample.id"
          type="button"
          class="script-picker-row"
          :data-testid="`script-picker-sample-${sample.id}`"
          role="menuitem"
          @click="pickSample(sample.id)"
        >
          <PhCrosshair
            v-if="sampleKinds.get(sample.id) === 'strategy'"
            :size="15"
            class="shrink-0 text-muted"
            :title="kindLabel('strategy')"
            aria-hidden="true"
          />
          <PhChartLine
            v-else-if="sampleKinds.get(sample.id) === 'indicator'"
            :size="15"
            class="shrink-0 text-muted"
            :title="kindLabel('indicator')"
            aria-hidden="true"
          />
          <span class="min-w-0 flex-1 truncate">{{ sample.name }}</span>
          <span v-if="sampleKinds.get(sample.id)" class="sr-only">
            {{ kindLabel(sampleKinds.get(sample.id)) }}
          </span>
        </button>
        <p class="px-2 pt-2 pb-0.5 text-caption font-medium tracking-label text-muted uppercase">
          {{ t('pine.editor.freePackGroup') }}
        </p>
        <button
          v-for="packScript in FREE_PACK_SCRIPTS"
          :key="packScript.id"
          type="button"
          class="script-picker-row script-picker-row--stacked"
          :data-testid="`script-picker-sample-${packScript.id}`"
          role="menuitem"
          @click="pickSample(packScript.id)"
        >
          <span class="flex w-full min-w-0 items-center gap-2">
            <PhCrosshair
              v-if="packKinds.get(packScript.id) === 'strategy'"
              :size="15"
              class="shrink-0 text-muted"
              :title="kindLabel('strategy')"
              aria-hidden="true"
            />
            <PhChartLine
              v-else-if="packKinds.get(packScript.id) === 'indicator'"
              :size="15"
              class="shrink-0 text-muted"
              :title="kindLabel('indicator')"
              aria-hidden="true"
            />
            <span class="min-w-0 flex-1 truncate">{{ packScript.name }}</span>
            <span v-if="packKinds.get(packScript.id)" class="sr-only">
              {{ kindLabel(packKinds.get(packScript.id)) }}
            </span>
          </span>
          <span class="script-picker-detail">{{ packDetail(packScript) }}</span>
          <span
            class="script-picker-risk"
            :class="riskNoteWarns(packScript.riskNote) ? 'script-picker-risk--warn' : ''"
            :data-testid="`script-picker-risk-${packScript.id}`"
          >
            <PhWarning
              v-if="riskNoteWarns(packScript.riskNote)"
              :size="13"
              class="shrink-0"
              aria-hidden="true"
            />
            <PhShieldCheck
              v-else-if="packScript.riskNote === 'house-risk'"
              :size="13"
              class="shrink-0"
              aria-hidden="true"
            />
            <PhInfo v-else :size="13" class="shrink-0" aria-hidden="true" />
            <span>{{ riskNoteText(packScript.riskNote) }}</span>
          </span>
        </button>
      </div>
    </template>
  </div>
</template>

<style scoped>
/* Same row geometry as the layout picker's rows, so every "pick the
   active entry" list in the app reads and taps the same way. flex:
   none is load-bearing: the menu is a height-capped scroll column,
   and a shrinkable row whose detail line wraps gets compressed to
   fewer lines than its content — the wrapped line then paints over
   the next row instead of pushing it down. Rows size to their
   content and the menu scrolls. */
.script-picker-row {
  display: flex;
  flex: none;
  width: 100%;
  min-height: 36px;
  align-items: center;
  gap: 0.5rem;
  border-radius: 0.375rem;
  padding: 0 0.5rem;
  text-align: left;
  font-size: var(--text-body);
  color: var(--color-text);
}

.script-picker-row:hover {
  background: var(--color-surface-muted);
}

/* Pack rows stack the metadata line under the name instead of
   squeezing it into the name's line, where it would truncate. */
.script-picker-row--stacked {
  flex-direction: column;
  align-items: stretch;
  gap: 0.125rem;
  padding-top: 0.375rem;
  padding-bottom: 0.375rem;
}

.script-picker-detail {
  font-size: var(--text-caption);
  line-height: 1.4;
  color: var(--color-muted);
  white-space: normal;
}

.script-picker-risk {
  display: flex;
  align-items: flex-start;
  gap: 0.375rem;
  font-size: var(--text-caption);
  line-height: 1.4;
  color: var(--color-muted);
  white-space: normal;
  text-align: left;
}

.script-picker-risk--warn {
  color: var(--color-warning);
}

@media (max-width: 1100px) {
  .script-picker-row {
    min-height: 44px;
  }
}
</style>
