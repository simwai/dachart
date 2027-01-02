<script setup lang="ts">
// The Indicators modal: TradingView's "Indicators, metrics, and
// strategies" dialog, carrying the content DaChart actually has —
// the user's own scripts (the personal section), the built-in
// technicals, the free pack, and the community library (publications
// with their real authors and boost counts, loaded from the community
// API when the dialog opens). There is no favorites store behind it,
// so the dialog shows none; a category with no scripts never appears.
// Picking a row adds the script to this pane at once (guests
// included — TradingView's signup wall on add is their gate, not a
// pattern to copy), and the dialog stays open so several scripts can
// be added in one visit.

import {
  PhFileText,
  PhInfo,
  PhMagnifyingGlass,
  PhShieldCheck,
  PhSparkle,
  PhWarning,
  PhX,
} from '@phosphor-icons/vue'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import { MAX_INDICATOR_PANES, studiesOfPane } from '@dachart/shared/layout.js'
import { applyScriptToPane } from '../pine/apply-study'
import {
  buildScriptCatalogue,
  catalogueGroups,
  filterScriptCatalogue,
} from '../pine/script-catalogue'
import { type ScriptCatalogueCategory } from '../pine/script-catalogue-category.type'
import { type PackRiskNote } from '../pine/pack-risk-note.type.js'
import { type ScriptCatalogueEntry } from '../pine/script-catalogue-entry.interface.js'
import { type ScriptCatalogueGroup } from '../pine/script-catalogue-group.interface.js'
import { type PublicationSummaryView } from '@dachart/shared/publication-summary-view.interface.js'
import { communityClient, libraryHref } from '../api/community-client'
import { useAuthStore } from '../stores/auth-store'
import { useLayoutStore } from '../stores/layout-store'
import { usePineStore } from '../stores/pine-store'
import AppButton from './app-button.vue'

interface Props {
  paneIndex: number
}

const props = defineProps<Props>()

const emit = defineEmits<{
  close: []
  openEditor: []
}>()

const { t } = useI18n()
const layout = useLayoutStore()
const pine = usePineStore()
const auth = useAuthStore()

const _query = ref('')
const _category = ref<ScriptCatalogueCategory | undefined>(undefined)
const _addingKey = ref<string | undefined>(undefined)
const _error = ref<string | undefined>(undefined)
const _searchInput = ref<HTMLInputElement | undefined>(undefined)

const _community = ref<readonly PublicationSummaryView[]>([])
const _entries = computed(() => buildScriptCatalogue(pine.scripts, _community.value))
const _groups = computed(() => catalogueGroups(_entries.value))
const _searching = computed(() => _query.value.trim() !== '')

// The selected category follows the navigation, but a category can
// empty out under the selection (the last saved script deleted in the
// editor), so the effective selection falls back to the first group
// that still has content instead of showing a blank list.
const _activeCategory = computed<ScriptCatalogueCategory | undefined>(() => {
  const selected = _groups.value.find((group) => group.category === _category.value)
  return (selected ?? _groups.value[0])?.category
})

const _visibleGroups = computed<readonly ScriptCatalogueGroup[]>(() => {
  if (_searching.value) {
    return catalogueGroups(filterScriptCatalogue(_entries.value, _query.value))
  }
  return _groups.value.filter((group) => group.category === _activeCategory.value)
})

interface KindSection {
  readonly kind: 'indicator' | 'strategy'
  readonly entries: readonly ScriptCatalogueEntry[]
}

// A category view splits into indicators and strategies sections the
// way TradingView's Technicals view does; a view holding one kind
// only renders without section headings. An entry whose declaration
// names no kind (a library) lists with the indicators — it is not a
// strategy, and a section of its own would promise a distinction the
// script never made.
function sectionsOf(group: ScriptCatalogueGroup): readonly KindSection[] {
  const indicators = group.entries.filter((entry) => entry.kind !== 'strategy')
  const strategies = group.entries.filter((entry) => entry.kind === 'strategy')
  return [
    { kind: 'indicator' as const, entries: indicators },
    { kind: 'strategy' as const, entries: strategies },
  ].filter((section) => section.entries.length > 0)
}

function showSectionHeadings(group: ScriptCatalogueGroup): boolean {
  return sectionsOf(group).length > 1
}

// How many instances of an entry this pane already carries: a saved
// script matches through its library id, everything else through its
// source (the instance's ground truth). The chip is a count of what
// is on the chart, never a popularity figure.
const _onChartCounts = computed<ReadonlyMap<string, number>>(() => {
  const pane = layout.panes[props.paneIndex]
  const counts = new Map<string, number>()
  if (pane === undefined) {
    return counts
  }
  const studies = studiesOfPane(pane)
  for (const entry of _entries.value) {
    const count = studies.filter(
      (study) =>
        (entry.scriptId !== undefined && study.scriptId === entry.scriptId) ||
        study.source === entry.source,
    ).length
    if (count > 0) {
      counts.set(entry.key, count)
    }
  }
  return counts
})

function groupHeading(category: ScriptCatalogueCategory): string {
  if (category === 'mine') {
    return t('chart.indicatorsModal.groupPersonal')
  }
  if (category === 'builtin') {
    return t('chart.indicatorsModal.groupBuiltIn')
  }
  if (category === 'community') {
    return t('chart.indicatorsModal.groupCommunity')
  }
  return t('chart.indicatorsModal.groupFreePack')
}

function categoryLabel(category: ScriptCatalogueCategory): string {
  if (category === 'mine') {
    return t('chart.indicatorsModal.categoryMine')
  }
  if (category === 'builtin') {
    return t('chart.indicatorsModal.categoryTechnicals')
  }
  if (category === 'community') {
    return t('chart.indicatorsModal.categoryCommunity')
  }
  return t('chart.indicatorsModal.categoryFreePackAll')
}

// The detail line under a pack entry, same rule as the editor's
// picker: only the fields the entry's metadata actually carries, each
// with its label; an entry with no documented field says so.
function packDetail(entry: ScriptCatalogueEntry): string {
  const rec = entry.recommendation
  if (rec === undefined) {
    return ''
  }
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

// The risk line under a pack entry, same rule as the editor's picker:
// what the entry does with risk, stated on the row itself.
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

async function communitySource(entry: ScriptCatalogueEntry): Promise<string | undefined> {
  if (entry.publicationId === undefined) {
    return entry.source
  }
  const result = await communityClient.detail(auth.accessToken ?? undefined, entry.publicationId)
  if (!result.ok) {
    _error.value = result.error.message
    return undefined
  }
  return result.value.source
}

async function onAdd(entry: ScriptCatalogueEntry): Promise<void> {
  if (_addingKey.value !== undefined) {
    return
  }
  _addingKey.value = entry.key
  _error.value = undefined
  const source = await communitySource(entry)
  if (source === undefined) {
    _addingKey.value = undefined
    return
  }
  const outcome = await applyScriptToPane(props.paneIndex, {
    name: entry.name,
    source,
    ...(entry.scriptId !== undefined ? { scriptId: entry.scriptId } : {}),
  })
  _addingKey.value = undefined
  if (outcome.kind === 'cap-refused') {
    _error.value = t('chart.pane.maxIndicatorPanes', { count: MAX_INDICATOR_PANES })
  } else if (outcome.kind === 'failed') {
    _error.value = outcome.message ?? t('chart.indicatorsModal.addFailed')
  }
}

// The row's read-more action. A community entry's full record is
// its publication page — description, author, source and discussion
// live there, not in the editor — so it navigates to the page. Every
// other entry (own scripts, built-ins, the free pack) opens in the
// Pine editor, where its source is the full description DaChart can
// honestly show.
async function onOpenEntry(entry: ScriptCatalogueEntry): Promise<void> {
  if (entry.publicationId !== undefined) {
    window.location.href = libraryHref(`/script/${entry.publicationId}`)
    return
  }
  if (entry.scriptId !== undefined) {
    pine.selectScript(entry.scriptId)
  } else {
    const source = await communitySource(entry)
    if (source === undefined) {
      return
    }
    pine.newDraft(source, entry.name)
  }
  emit('openEditor')
  emit('close')
}

// Picking a category leaves the search behind: the search spans all
// categories, so staying in it after a pick would hide the very list
// the user just chose.
function onSelectCategory(category: ScriptCatalogueCategory): void {
  _category.value = category
  _query.value = ''
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') {
    emit('close')
  }
}

onMounted(() => {
  window.addEventListener('keydown', onKeydown)
  _searchInput.value?.focus()
  void loadCommunity()
})

// The community section: the picks shelf first, then the most
// boosted publications, deduplicated — the modal is a picker, so it
// leads with what other readers already found worth boosting.
async function loadCommunity(): Promise<void> {
  const token = auth.accessToken ?? undefined
  const [picksResult, feedResult] = await Promise.all([
    communityClient.picks(token),
    communityClient.feed(token, { sort: 'top', limit: 50 }),
  ])
  const merged = new Map<string, PublicationSummaryView>()
  if (picksResult.ok) {
    for (const publication of picksResult.value) {
      merged.set(publication.id, publication)
    }
  }
  if (feedResult.ok) {
    for (const publication of feedResult.value.data) {
      if (!merged.has(publication.id)) {
        merged.set(publication.id, publication)
      }
    }
  }
  _community.value = [...merged.values()]
}

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
})
</script>

<template>
  <section
    class="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3"
    data-testid="indicators-modal"
    role="dialog"
    aria-modal="true"
    :aria-label="t('chart.indicatorsModal.aria')"
    @click.self="emit('close')"
  >
    <div
      class="flex h-[min(620px,calc(100dvh-2rem))] w-full max-w-2xl flex-col overflow-hidden rounded-[var(--radius-card)] border border-border bg-surface shadow-lg"
    >
      <div class="flex items-center gap-2 border-b border-border px-4 py-3">
        <h2 class="flex-1 truncate text-body font-semibold">
          {{ t('chart.indicatorsModal.title') }}
        </h2>
        <AppButton
          :icon="PhX"
          :tooltip="t('chart.indicatorsModal.close')"
          variant="ghost"
          testid="indicators-modal-close"
          @click="emit('close')"
        />
      </div>
      <div class="border-b border-border px-4 py-2.5">
        <label
          class="flex items-center gap-2 rounded-md border border-border bg-surface-muted px-2 py-1.5 focus-within:border-accent"
        >
          <PhMagnifyingGlass :size="16" aria-hidden="true" class="shrink-0 text-muted" />
          <input
            ref="_searchInput"
            v-model="_query"
            type="search"
            class="min-w-0 flex-1 bg-transparent text-body text-fg outline-none"
            data-testid="indicators-modal-search"
            :placeholder="t('chart.indicatorsModal.searchPlaceholder')"
            :aria-label="t('chart.indicatorsModal.searchPlaceholder')"
          />
        </label>
      </div>
      <div class="flex min-h-0 flex-1 max-[639px]:flex-col min-[640px]:flex-row">
        <nav
          class="flex shrink-0 gap-4 overflow-x-auto border-border px-3 py-2 max-[639px]:border-b min-[640px]:w-48 min-[640px]:flex-col min-[640px]:gap-3 min-[640px]:overflow-y-auto min-[640px]:border-r min-[640px]:py-3"
          :aria-label="t('chart.indicatorsModal.navigation')"
        >
          <div
            v-for="group in _groups"
            :key="group.category"
            class="flex shrink-0 flex-col gap-0.5"
          >
            <p class="px-2 text-caption font-semibold tracking-wide text-muted uppercase">
              {{ groupHeading(group.category) }}
            </p>
            <button
              type="button"
              class="rounded-md px-2 py-1.5 text-left text-body whitespace-nowrap"
              :class="
                !_searching && _activeCategory === group.category
                  ? 'bg-surface-muted font-medium text-accent'
                  : 'text-fg hover:bg-surface-muted'
              "
              :data-testid="`indicators-modal-category-${group.category}`"
              :aria-current="!_searching && _activeCategory === group.category ? 'true' : undefined"
              @click="onSelectCategory(group.category)"
            >
              {{ categoryLabel(group.category) }}
            </button>
          </div>
        </nav>
        <div class="min-w-0 flex-1 overflow-y-auto px-2 py-2" data-testid="indicators-modal-list">
          <p v-if="_error" class="px-2 py-1 text-body text-danger" role="alert">{{ _error }}</p>
          <p
            v-if="_visibleGroups.length === 0"
            class="px-2 py-6 text-center text-body text-muted"
            data-testid="indicators-modal-empty"
          >
            {{ t('chart.indicatorsModal.noResults') }}
          </p>
          <template v-for="group in _visibleGroups" :key="group.category">
            <p
              v-if="_searching"
              class="px-2 pt-2 pb-1 text-caption font-semibold tracking-wide text-muted uppercase"
            >
              {{ groupHeading(group.category) }} · {{ categoryLabel(group.category) }}
            </p>
            <template v-for="section in sectionsOf(group)" :key="section.kind">
              <p
                v-if="showSectionHeadings(group)"
                class="px-2 pt-2 pb-1 text-caption font-semibold tracking-wide text-muted uppercase"
                :data-testid="`indicators-modal-section-${section.kind}`"
              >
                {{
                  section.kind === 'strategy'
                    ? t('chart.indicatorsModal.sectionStrategies')
                    : t('chart.indicatorsModal.sectionIndicators')
                }}
              </p>
              <div
                v-for="entry in section.entries"
                :key="entry.key"
                class="flex items-start gap-1 rounded-md px-2 py-2 hover:bg-surface-muted"
                :data-testid="`indicators-modal-row-${entry.key}`"
              >
                <button
                  type="button"
                  class="min-w-0 flex-1 text-left"
                  :disabled="_addingKey !== undefined"
                  :aria-label="entry.title"
                  @click="onAdd(entry)"
                >
                  <span class="flex items-center gap-1.5">
                    <span
                      v-if="entry.kind === 'strategy'"
                      class="shrink-0 text-accent"
                      :title="t('chart.indicatorsModal.strategyMark')"
                      role="img"
                      :aria-label="t('chart.indicatorsModal.strategyMark')"
                    >
                      <PhSparkle :size="14" aria-hidden="true" />
                    </span>
                    <span class="truncate text-body font-medium text-accent">{{
                      entry.title
                    }}</span>
                    <span
                      v-if="_onChartCounts.get(entry.key)"
                      class="shrink-0 rounded bg-surface-muted px-1 py-0.5 text-caption text-muted"
                      data-testid="indicators-modal-on-chart"
                    >
                      {{ t('chart.indicatorsModal.onChart') }} · {{ _onChartCounts.get(entry.key) }}
                    </span>
                    <span v-if="_addingKey === entry.key" class="shrink-0 text-caption text-muted">
                      {{ t('chart.pane.running') }}
                    </span>
                  </span>
                  <span v-if="entry.author" class="block truncate text-caption text-muted">
                    {{ entry.author }}
                    <template v-if="entry.boosts !== undefined">
                      · {{ entry.boosts }} {{ t('community.boosts') }}
                    </template>
                  </span>
                  <span v-if="entry.recommendation" class="block truncate text-caption text-muted">
                    {{ packDetail(entry) }}
                  </span>
                  <span
                    v-if="entry.riskNote"
                    class="flex items-start gap-1.5 text-caption"
                    :class="riskNoteWarns(entry.riskNote) ? 'text-warning' : 'text-muted'"
                    :data-testid="`indicators-modal-risk-${entry.key}`"
                  >
                    <PhWarning
                      v-if="riskNoteWarns(entry.riskNote)"
                      :size="13"
                      class="mt-0.5 shrink-0"
                      aria-hidden="true"
                    />
                    <PhShieldCheck
                      v-else-if="entry.riskNote === 'house-risk'"
                      :size="13"
                      class="mt-0.5 shrink-0"
                      aria-hidden="true"
                    />
                    <PhInfo v-else :size="13" class="mt-0.5 shrink-0" aria-hidden="true" />
                    <span>{{ riskNoteText(entry.riskNote) }}</span>
                  </span>
                </button>
                <button
                  type="button"
                  class="shrink-0 rounded p-1.5 text-muted hover:bg-surface hover:text-fg"
                  :title="
                    entry.publicationId !== undefined
                      ? t('community.openScript')
                      : t('chart.indicatorsModal.openInEditor')
                  "
                  :aria-label="
                    entry.publicationId !== undefined
                      ? t('community.openScript')
                      : t('chart.indicatorsModal.openInEditor')
                  "
                  :data-testid="`indicators-modal-open-editor-${entry.key}`"
                  @click="onOpenEntry(entry)"
                >
                  <PhFileText :size="16" aria-hidden="true" />
                </button>
              </div>
            </template>
          </template>
        </div>
      </div>
    </div>
  </section>
</template>
