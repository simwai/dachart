<script setup lang="ts">
import {
  PhBug,
  PhCaretDown,
  PhChartLine,
  PhCheck,
  PhCopy,
  PhCrosshair,
  PhDotsThreeVertical,
  PhFilePlus,
  PhFloppyDisk,
  PhFolderOpen,
  PhInfo,
  PhPalette,
  PhPlay,
  PhSlidersHorizontal,
  PhTrash,
  PhX,
} from "@phosphor-icons/vue"
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from "vue"
import { useI18n } from "vue-i18n"

import { timeframeMs } from "../../shared/candle.js"
import { panelStudyCount, studiesOfPane } from "../../shared/layout.js"
import { toPropertyOverrideRecord } from "../../shared/tester-properties.js"
import {
  MAX_PINE_LOG_ENTRIES,
  MAX_SCRIPT_DRAWINGS,
  PINE_PROTOCOL_VERSION,
  toPineTimeframe,
  type PineDebugRequest,
  type PineInputValue,
  type PineRunRequest,
} from "../../shared/pine.js"
import { useLayoutMode } from "../composables/use-layout-mode"
import { anchoredPanelShiftPx } from "../pine/anchored-panel"
import {
  clampEditorDockHeightPx,
  EDITOR_DOCK_DEFAULT_HEIGHT_PX,
  EDITOR_DOCK_KEY_STEP_PX,
  editorDockDragMaxPx,
} from "../pine/editor-dock-height"
import { EDITOR_THEMES } from "../pine/editor-themes"
import { editorTargetSnapshot, shouldRerunForTargetChange } from "../pine/editor-rerun"
import { MAX_INDICATOR_PANES } from "../pine/sub-pane-stack"
import { PINE_FILE_ACCEPT, readPineFile } from "../pine/open-file"
import { buildConsoleModel, type PineConsoleModel } from "../pine/pine-console"
import { closedRunCandles } from "../pine/replay"
import { FREE_PACK_SCRIPTS, SAMPLE_SCRIPTS, type FreePackScript } from "../pine/sample-scripts"
import { scriptKindOf, type ScriptKind } from "../pine/script-kind"
import { useAuthStore } from "../stores/auth-store"
import { useLayoutStore } from "../stores/layout-store"
import { useMarketStore } from "../stores/market-store"
import { usePineStore } from "../stores/pine-store"
import { useReplayStore } from "../stores/replay-store"
import { useSettingsStore } from "../stores/settings-store"
import AppButton from "./app-button.vue"
import CodeEditor from "./code-editor.vue"
import PineConsole from "./pine-console.vue"
import PineDebugger from "./pine-debugger.vue"
import ScriptInputs from "./script-inputs.vue"

interface Props {
  overlay?: boolean
}

const props = withDefaults(defineProps<Props>(), { overlay: false })

const { t } = useI18n()

const emit = defineEmits<{ close: []; applied: [] }>()

const auth = useAuthStore()
const layout = useLayoutStore()
const market = useMarketStore()
const pine = usePineStore()
const replay = useReplayStore()
const settings = useSettingsStore()

const _editor = ref<InstanceType<typeof CodeEditor> | undefined>(undefined)
const _fileInput = ref<HTMLInputElement | undefined>(undefined)
const _openError = ref<string | undefined>(undefined)
const _dragActive = ref(false)
const _cursorLine = ref(pine.editorCursor.line)
const _cursorCol = ref(pine.editorCursor.col)
const _inputsOpen = ref(false)
const _themeOpen = ref(false)
const _themeAnchor = ref<HTMLElement | undefined>(undefined)
const _themePanelShiftPx = ref(0)
const _moreOpen = ref(false)

// The execution-model disclosure lives behind this dialog; the editor
// only carries its one-line form, so the full prose cannot eat editor
// height on a phone. The opener is kept so closing the dialog hands
// focus back to the icon that asked, the way the strategy tester's
// metric info dialog treats a reader's place.
const _executionInfoOpen = ref(false)
const _executionInfoOpener = ref<HTMLElement | undefined>(undefined)
const _executionInfoCloseButton = ref<HTMLButtonElement | undefined>(undefined)

function openExecutionInfo(event: MouseEvent): void {
  _executionInfoOpener.value =
    event.currentTarget instanceof HTMLElement ? event.currentTarget : undefined
  _executionInfoOpen.value = true
  void nextTick(() => {
    _executionInfoCloseButton.value?.focus()
  })
}

function closeExecutionInfo(): void {
  _executionInfoOpen.value = false
  _executionInfoOpener.value?.focus()
  _executionInfoOpener.value = undefined
}

// The theme panel's width is its w-52 class (13rem); the viewport
// clamp below needs the number the class produces, so the two are
// stated side by side -- here and in the panel's class list.
const THEME_PANEL_WIDTH_PX = 208
const THEME_PANEL_MARGIN_PX = 8

// The panel hangs off the button's right edge; on a phone the
// footer's wrapped row puts that button at the left edge, where the
// anchored panel would start off-screen, so opening measures the
// button and shifts the panel back inside the viewport.
function onToggleThemePicker(): void {
  if (!_themeOpen.value) {
    const anchor = _themeAnchor.value
    if (anchor) {
      _themePanelShiftPx.value = anchoredPanelShiftPx({
        anchorEdgePx: anchor.getBoundingClientRect().right,
        panelWidthPx: THEME_PANEL_WIDTH_PX,
        viewportWidthPx: window.innerWidth,
        marginPx: THEME_PANEL_MARGIN_PX,
      })
    }
  }
  _themeOpen.value = !_themeOpen.value
}

const { isDesktop: _isDesktop } = useLayoutMode()

// The overlay on a phone or tablet gets one compact primary row
// (picker, Run, overflow, close); the desktop header below keeps its
// full row of labelled controls. Nothing is removed: the overflow
// menu carries every other action, one extra tap away.
const _compactHeader = computed(() => props.overlay && !_isDesktop.value)

function pickTheme(id: string): void {
  settings.setEditorTheme(id)
  _themeOpen.value = false
}
const _debugOpen = ref(false)
let _rerunTimer: ReturnType<typeof setTimeout> | undefined

const _result = computed(() => pine.result)
const _errors = computed(() => _result.value?.errors ?? [])

const EMPTY_CONSOLE_MODEL: PineConsoleModel = {
  entries: [],
  truncated: 0,
  errorCount: 0,
  warningCount: 0,
}
const _consoleOpen = ref(false)
const _consoleModel = computed(() =>
  _result.value ? buildConsoleModel(_result.value) : EMPTY_CONSOLE_MODEL,
)

// The docked editor's code height: dragged by the handle on the
// section's top edge, persisted as a client preference. The live
// value stays local while a drag runs; the store hears only the
// released height, so a drag does not write storage per pixel.
const _sectionEl = ref<HTMLElement | undefined>(undefined)
const _dockHeightPx = ref(settings.editorDockHeightPx)
const _dockDragging = ref(false)
let _dockDrag: { startY: number; startHeightPx: number; maxHeightPx: number } | undefined

function dockDragMaxPx(section: HTMLElement, startHeightPx: number): number {
  // The editor grows into the chart area above the dock; measuring
  // that area at drag start is what keeps the chart's minimum
  // height honest at every window size and toolbar wrap.
  const paneArea = section.closest("main")?.querySelector<HTMLElement>(".pane-area")
  if (paneArea) {
    return editorDockDragMaxPx(startHeightPx, paneArea.getBoundingClientRect().height)
  }
  return editorDockDragMaxPx(startHeightPx, window.innerHeight)
}

function onDockResizeStart(event: PointerEvent): void {
  const section = _sectionEl.value
  if (!section || _dockDrag !== undefined) {
    return
  }
  _dockDrag = {
    startY: event.clientY,
    startHeightPx: _dockHeightPx.value,
    maxHeightPx: dockDragMaxPx(section, _dockHeightPx.value),
  }
  ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
  _dockDragging.value = true
}

function onDockResizeMove(event: PointerEvent): void {
  const drag = _dockDrag
  if (!drag) {
    return
  }
  _dockHeightPx.value = clampEditorDockHeightPx(
    drag.startHeightPx + (drag.startY - event.clientY),
    drag.maxHeightPx,
  )
}

function onDockResizeEnd(): void {
  if (_dockDrag === undefined) {
    return
  }
  _dockDrag = undefined
  _dockDragging.value = false
  settings.setEditorDockHeightPx(_dockHeightPx.value)
}

function onDockResizeKeydown(event: KeyboardEvent): void {
  if (event.key !== "ArrowDown" && event.key !== "ArrowUp") {
    return
  }
  event.preventDefault()
  const section = _sectionEl.value
  if (!section) {
    return
  }
  const delta = event.key === "ArrowUp" ? EDITOR_DOCK_KEY_STEP_PX : -EDITOR_DOCK_KEY_STEP_PX
  _dockHeightPx.value = clampEditorDockHeightPx(
    _dockHeightPx.value + delta,
    dockDragMaxPx(section, _dockHeightPx.value),
  )
  settings.setEditorDockHeightPx(_dockHeightPx.value)
}

function onDockResizeDblClick(): void {
  _dockHeightPx.value = EDITOR_DOCK_DEFAULT_HEIGHT_PX
  settings.setEditorDockHeightPx(_dockHeightPx.value)
}

// A failed compile must be visible without the reader hunting for
// it: a result carrying a compile error opens the console on its
// own. Runtime errors do not force it open -- they arrive with a
// finished run the reader is already looking at, and the toggle's
// badge carries their count.
watch(
  () => pine.result,
  (result) => {
    if (result?.errors.some((error) => error.severity === "error" && error.phase !== "runtime")) {
      _consoleOpen.value = true
    }
  },
)
const _errorCount = computed(() => _errors.value.filter((e) => e.severity === "error").length)
const _warningCount = computed(() => _errors.value.filter((e) => e.severity === "warning").length)

const _targetPaneIndex = computed(() => (pine.targetPane >= 0 ? pine.targetPane : 0))

const _targetPaneState = computed(() => layout.panes[_targetPaneIndex.value])

const _targetSnapshot = computed(() => {
  const pane = _targetPaneState.value
  return pane ? editorTargetSnapshot(_targetPaneIndex.value, pane) : undefined
})

const _runLabel = computed(() => {
  const pane = _targetPaneState.value
  return pane ? `${pane.symbolId} · ${pane.timeframe}` : t("pine.editor.noPane")
})

const _pickerOpen = ref(false)

// The trigger names the script that is open in the editor. Without a
// saved script in the buffer (new draft, sample, file opened from
// disk) it falls back to the placeholder, exactly as the native
// select did, and no list entry is marked: a draft has no saved
// entry, so marking one would claim a state the editor is not in.
const _pickerLabel = computed(() =>
  pine.activeId !== undefined ? pine.name : t("pine.editor.openScriptPlaceholder"),
)

function onPickSaved(id: string): void {
  _pickerOpen.value = false
  pine.selectScript(id)
}

function onPickSample(id: string): void {
  _pickerOpen.value = false
  const sample = [...SAMPLE_SCRIPTS, ...FREE_PACK_SCRIPTS].find((entry) => entry.id === id)
  if (sample) {
    pine.newDraft(sample.source, sample.name)
  }
}

function onPickNew(): void {
  _pickerOpen.value = false
  pine.newDraft()
}

// Kind marks come from each script's own declaration (script-kind).
// The built-in lists resolve once because their sources never
// change at runtime; saved scripts resolve per list state.
const _sampleKinds = new Map(
  SAMPLE_SCRIPTS.map((entry) => [entry.id, scriptKindOf(entry.source)] as const),
)
const _packKinds = new Map(
  FREE_PACK_SCRIPTS.map((entry) => [entry.id, scriptKindOf(entry.source)] as const),
)
const _savedKinds = computed(
  () => new Map(pine.scripts.map((entry) => [entry.id, scriptKindOf(entry.source)] as const)),
)

function kindLabel(kind: ScriptKind | undefined): string {
  if (kind === "strategy") {
    return t("pine.editor.kindStrategy")
  }
  if (kind === "indicator") {
    return t("pine.editor.kindIndicator")
  }
  return ""
}

// The detail line under a pack entry: only the fields the entry's
// metadata actually carries, each with its label. An entry with no
// documented field says so instead of showing an empty line.
function packDetail(entry: FreePackScript): string {
  const rec = entry.recommendation
  const parts: string[] = []
  if (rec.symbols) {
    parts.push(`${t("pine.editor.recSymbols")}: ${rec.symbols}`)
  }
  if (rec.timeframes) {
    parts.push(`${t("pine.editor.recTimeframes")}: ${rec.timeframes}`)
  }
  if (rec.parameters) {
    parts.push(`${t("pine.editor.recParameters")}: ${rec.parameters}`)
  }
  return parts.length > 0 ? parts.join(" · ") : t("pine.editor.noRecommendation")
}

function onName(event: Event): void {
  pine.setName((event.target as HTMLInputElement).value)
}

async function onSave(): Promise<void> {
  await pine.save(auth.accessToken)
}

async function onSaveAs(): Promise<void> {
  await pine.saveAs(auth.accessToken)
}

async function loadLocalFile(file: File): Promise<void> {
  const opened = await readPineFile(file)
  if (!opened.ok) {
    _openError.value = opened.error.message
    return
  }
  _openError.value = undefined
  pine.newDraft(opened.value.source, opened.value.title)
}

function onOpenFile(): void {
  _fileInput.value?.click()
}

// The compact header's overflow menu: each entry runs its action and
// closes the menu, so every desktop-header action stays two taps away.
function onMenuOpenFile(): void {
  _moreOpen.value = false
  onOpenFile()
}

function onMenuSave(): void {
  _moreOpen.value = false
  void onSave()
}

function onMenuSaveAs(): void {
  _moreOpen.value = false
  void onSaveAs()
}

function onMenuNew(): void {
  _moreOpen.value = false
  pine.newDraft()
}

function onMenuDelete(): void {
  _moreOpen.value = false
  void onRemove()
}

function onMenuInputs(): void {
  _moreOpen.value = false
  _inputsOpen.value = !_inputsOpen.value
}

function onMenuDebug(): void {
  _moreOpen.value = false
  _debugOpen.value = !_debugOpen.value
}

async function onFilePicked(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  // Resetting the value lets the same file be picked again after it was
  // closed or edited on disk; without it the browser suppresses the event.
  input.value = ""
  if (file) {
    await loadLocalFile(file)
  }
}

function onDragOver(event: DragEvent): void {
  if (event.dataTransfer?.types.includes("Files")) {
    _dragActive.value = true
  }
}

function onDragLeave(event: DragEvent): void {
  if (event.currentTarget === event.target) {
    _dragActive.value = false
  }
}

async function onDrop(event: DragEvent): Promise<void> {
  _dragActive.value = false
  const file = event.dataTransfer?.files[0]
  if (file) {
    await loadLocalFile(file)
  }
}

async function onRemove(): Promise<void> {
  await pine.remove(auth.accessToken)
}

function scheduleRun(): void {
  if (_rerunTimer) {
    clearTimeout(_rerunTimer)
  }
  _rerunTimer = setTimeout(() => {
    void runNow()
  }, 450)
}

/**
 * Assemble the run request for the targeted pane (closed candles only:
 * the bar that is still forming never reaches the engine). Shared by
 * the normal run and every debug action, so the debugger always runs
 * exactly what a normal run would.
 */
function buildRequest(): { paneIndex: number; request: PineRunRequest } | undefined {
  const paneIndex = pine.targetPane >= 0 ? pine.targetPane : 0
  const pane = layout.panes[paneIndex]
  if (!pane) {
    return undefined
  }
  const pineTimeframe = toPineTimeframe(pane.timeframe)
  if (!pineTimeframe) {
    return undefined
  }
  const barMs = timeframeMs(pane.timeframe) ?? 0
  const candles = closedRunCandles(
    market.seriesFor(pane),
    barMs,
    Date.now(),
    replay.active ? replay.cutoffMs : undefined,
  )
  return {
    paneIndex,
    request: {
      protocolVersion: PINE_PROTOCOL_VERSION,
      source: pine.source,
      symbol: pane.symbolId,
      timeframe: pineTimeframe,
      candles,
      inputs: pine.overridesFor(pine.inputs),
      ...(pine.sessionTesterProperties !== undefined
        ? { properties: toPropertyOverrideRecord(pine.sessionTesterProperties) }
        : {}),
    },
  }
}

async function runNow(switchToChart = false): Promise<void> {
  const built = buildRequest()
  if (!built) {
    return
  }
  const pane = layout.panes[built.paneIndex]
  if (!pane) {
    return
  }
  // Every run applies as a NEW study instance on the pane (TradingView
  // stacks studies; nothing is replaced). The instance id is minted
  // before the run so the result lands under it directly.
  const instanceId = crypto.randomUUID()
  pine.clearCapRefusal()
  pine.setTargetPane(built.paneIndex)
  pine.markRunInstance(built.paneIndex, instanceId)
  await pine.run(built.request)
  if (pine.status !== "done") {
    return
  }
  const overlay = pine.result?.meta?.overlay === true
  const existing = studiesOfPane(pane)
  if (!overlay && panelStudyCount(existing) >= MAX_INDICATOR_PANES) {
    // The panel cap refuses the study: it is not applied and not
    // persisted; the pane shows the plain cap notice instead.
    pine.removeAppliedInstance(built.paneIndex, instanceId)
    pine.noteCapRefusal(built.paneIndex)
    return
  }
  // The applied study belongs to the layout: it stays on the pane
  // (and is restored on load) until it is removed or the layout
  // changes. Only the overrides this run used are kept.
  layout.updatePane(built.paneIndex, {
    studies: [
      ...existing,
      {
        id: instanceId,
        name: pine.name,
        source: built.request.source,
        ...(pine.activeId !== undefined ? { scriptId: pine.activeId } : {}),
        inputs: { ...built.request.inputs },
        ...(pine.sessionTesterProperties !== undefined
          ? { testerProperties: { ...pine.sessionTesterProperties } }
          : {}),
        overlay,
      },
    ],
  })
  if (switchToChart) {
    emit("applied")
  }
}

function onRunClick(): void {
  void runNow(true)
}

const _debugBarCount = computed(() => buildRequest()?.request.candles.length ?? 0)
const _debugErrors = computed(() => pine.debugResult?.errors ?? [])

async function dispatchDebug(
  partial: Omit<PineDebugRequest, "run" | "breakpoints">,
  withBreakpoints = true,
): Promise<void> {
  const built = buildRequest()
  if (!built) {
    return
  }
  pine.setTargetPane(built.paneIndex)
  await pine.debug(
    {
      run: built.request,
      breakpoints: withBreakpoints ? pine.breakpoints : [],
      ...partial,
    },
    built.paneIndex,
  )
}

function onDebugStart(): void {
  if (pine.breakpoints.length > 0) {
    void dispatchDebug({ mode: "breakpoint", skipHits: 0 })
  } else {
    void dispatchDebug({ mode: "bar", targetBar: 0 })
  }
}

function onDebugContinue(): void {
  const halt = pine.debugHalt
  if (!halt) {
    return
  }
  // Continue from the halt's cursor: hits before its bar are ignored,
  // and the hits already consumed on its bar are passed over.
  void dispatchDebug({ mode: "breakpoint", fromBar: halt.bar, skipHits: halt.hitsOnBar })
}

function onDebugStep(): void {
  const halt = pine.debugHalt
  if (!halt) {
    return
  }
  // Step advances exactly one bar boundary from the halt point, with
  // breakpoints disarmed: mid-bar halt -> end of the same bar (a
  // breakpoint on that bar would otherwise re-halt at the same point),
  // end-of-bar halt -> end of the next bar.
  void dispatchDebug({ mode: "bar", targetBar: halt.midBar ? halt.bar : halt.bar + 1 }, false)
}

function onDebugRunToBar(bar: number): void {
  void dispatchDebug({ mode: "bar", targetBar: bar })
}

watch(
  () => pine.debugHalt,
  (halt) => {
    if (halt?.line != null) {
      _editor.value?.scrollToLine(halt.line)
    }
  },
)

function onInputChange(id: string, value: PineInputValue): void {
  pine.setInputValue(id, value)
  if (pine.status === "done" || pine.status === "failed") {
    scheduleRun()
  }
}

function onCursor(line: number, col: number): void {
  _cursorLine.value = line
  _cursorCol.value = col
  pine.setEditorCursor(line, col)
}

onMounted(() => {
  _editor.value?.restoreCursor(pine.editorCursor.line, pine.editorCursor.col)
})

watch(
  () => pine.editorLoadRevision,
  async (revision) => {
    if (revision === 0) {
      return
    }
    await nextTick()
    _editor.value?.restoreCursor(pine.editorCursor.line, pine.editorCursor.col)
  },
)

function jumpToError(line: number | undefined): void {
  if (line !== undefined) {
    _editor.value?.scrollToLine(line)
  }
}

// A series change on the targeted pane re-runs the editor's script
// against the new candles; a switch to another pane only retargets
// the editor and must not run anything -- the pane landed on already
// carries its studies, and an editor run would stack a fresh copy
// of the script onto it (see pine/editor-rerun).
watch(_targetSnapshot, (next, previous) => {
  if (!shouldRerunForTargetChange(previous, next)) {
    return
  }
  if (pine.status === "done" || pine.status === "failed") {
    scheduleRun()
  }
})

onUnmounted(() => {
  if (_rerunTimer) {
    clearTimeout(_rerunTimer)
  }
})
</script>

<template>
  <section
    ref="_sectionEl"
    :class="[
      props.overlay
        ? 'pine-editor-overlay fixed inset-0 z-40 flex flex-col gap-1 overflow-y-auto bg-surface p-3 max-[768px]:pb-[var(--phone-tab-bar-reserve)]'
        : 'flex flex-col gap-2 rounded-[var(--radius-card)] border border-border bg-surface p-2',
      _dragActive ? 'outline-2 outline-accent outline-dashed' : '',
    ]"
    data-testid="pine-editor"
    :data-drag-active="_dragActive || undefined"
    :aria-label="props.overlay ? t('pine.editor.overlayLabel') : undefined"
    @dragover.prevent="onDragOver"
    @dragleave="onDragLeave"
    @drop.prevent="onDrop"
  >
    <!-- The dock's resize handle: the divider between the chart and
         the dock, draggable on the desktop layout. The overlay
         editor is a full-screen sheet and has no divider to drag. -->
    <div
      v-if="!props.overlay"
      class="editor-dock-handle"
      :class="{ 'is-dragging': _dockDragging }"
      role="separator"
      aria-orientation="horizontal"
      tabindex="0"
      data-testid="editor-dock-resize"
      :aria-label="t('pine.editor.resizeDock')"
      @pointerdown="onDockResizeStart"
      @pointermove="onDockResizeMove"
      @pointerup="onDockResizeEnd"
      @pointercancel="onDockResizeEnd"
      @keydown="onDockResizeKeydown"
      @dblclick="onDockResizeDblClick"
      @contextmenu.prevent
    >
      <span class="editor-dock-grip" aria-hidden="true" />
    </div>
    <header v-if="_compactHeader" class="editor-compact-header relative flex items-center gap-1">
      <div class="relative min-w-0 flex-1">
        <button
          type="button"
          class="flex h-8 w-full items-center gap-1.5 rounded-md border border-border bg-surface-muted px-1.5 text-body text-fg"
          :aria-label="t('pine.editor.openScript')"
          aria-haspopup="menu"
          :aria-expanded="_pickerOpen"
          data-testid="script-picker"
          @click="_pickerOpen = !_pickerOpen"
        >
          <span class="min-w-0 flex-1 truncate text-left">{{ _pickerLabel }}</span>
          <PhCaretDown :size="14" class="shrink-0" aria-hidden="true" />
        </button>
        <template v-if="_pickerOpen">
          <button
            type="button"
            class="fixed inset-0 z-40 h-full w-full cursor-default"
            :aria-label="t('pine.editor.closeScriptList')"
            data-testid="script-picker-backdrop"
            @click="_pickerOpen = false"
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
              @click="onPickNew"
            >
              <span class="min-w-0 flex-1 truncate">{{ t("pine.editor.newScript") }}</span>
            </button>
            <template v-if="pine.scripts.length > 0">
              <p
                class="px-2 pt-2 pb-0.5 text-caption font-medium tracking-label text-muted uppercase"
              >
                {{ t("pine.editor.savedGroup") }}
              </p>
              <button
                v-for="script in pine.scripts"
                :key="script.id"
                type="button"
                class="script-picker-row"
                :data-testid="`script-picker-item-${script.id}`"
                role="menuitem"
                @click="onPickSaved(script.id)"
              >
                <PhCrosshair
                  v-if="_savedKinds.get(script.id) === 'strategy'"
                  :size="15"
                  class="shrink-0 text-muted"
                  :title="kindLabel('strategy')"
                  aria-hidden="true"
                />
                <PhChartLine
                  v-else-if="_savedKinds.get(script.id) === 'indicator'"
                  :size="15"
                  class="shrink-0 text-muted"
                  :title="kindLabel('indicator')"
                  aria-hidden="true"
                />
                <span class="min-w-0 flex-1 truncate">{{ script.name }}</span>
                <span v-if="_savedKinds.get(script.id)" class="sr-only">
                  {{ kindLabel(_savedKinds.get(script.id)) }}
                </span>
                <PhCheck v-if="script.id === pine.activeId" :size="16" aria-hidden="true" />
              </button>
            </template>
            <p
              class="px-2 pt-2 pb-0.5 text-caption font-medium tracking-label text-muted uppercase"
            >
              {{ t("pine.editor.samplesGroup") }}
            </p>
            <button
              v-for="sample in SAMPLE_SCRIPTS"
              :key="sample.id"
              type="button"
              class="script-picker-row"
              :data-testid="`script-picker-sample-${sample.id}`"
              role="menuitem"
              @click="onPickSample(sample.id)"
            >
              <PhCrosshair
                v-if="_sampleKinds.get(sample.id) === 'strategy'"
                :size="15"
                class="shrink-0 text-muted"
                :title="kindLabel('strategy')"
                aria-hidden="true"
              />
              <PhChartLine
                v-else-if="_sampleKinds.get(sample.id) === 'indicator'"
                :size="15"
                class="shrink-0 text-muted"
                :title="kindLabel('indicator')"
                aria-hidden="true"
              />
              <span class="min-w-0 flex-1 truncate">{{ sample.name }}</span>
              <span v-if="_sampleKinds.get(sample.id)" class="sr-only">
                {{ kindLabel(_sampleKinds.get(sample.id)) }}
              </span>
            </button>
            <p
              class="px-2 pt-2 pb-0.5 text-caption font-medium tracking-label text-muted uppercase"
            >
              {{ t("pine.editor.freePackGroup") }}
            </p>
            <button
              v-for="packScript in FREE_PACK_SCRIPTS"
              :key="packScript.id"
              type="button"
              class="script-picker-row script-picker-row--stacked"
              :data-testid="`script-picker-sample-${packScript.id}`"
              role="menuitem"
              @click="onPickSample(packScript.id)"
            >
              <span class="flex w-full min-w-0 items-center gap-2">
                <PhCrosshair
                  v-if="_packKinds.get(packScript.id) === 'strategy'"
                  :size="15"
                  class="shrink-0 text-muted"
                  :title="kindLabel('strategy')"
                  aria-hidden="true"
                />
                <PhChartLine
                  v-else-if="_packKinds.get(packScript.id) === 'indicator'"
                  :size="15"
                  class="shrink-0 text-muted"
                  :title="kindLabel('indicator')"
                  aria-hidden="true"
                />
                <span class="min-w-0 flex-1 truncate">{{ packScript.name }}</span>
                <span v-if="_packKinds.get(packScript.id)" class="sr-only">
                  {{ kindLabel(_packKinds.get(packScript.id)) }}
                </span>
              </span>
              <span class="script-picker-detail">{{ packDetail(packScript) }}</span>
            </button>
          </div>
        </template>
      </div>
      <input
        ref="_fileInput"
        type="file"
        class="hidden"
        :accept="PINE_FILE_ACCEPT"
        data-testid="script-open-file-input"
        :aria-label="t('pine.editor.openFileInput')"
        @change="onFilePicked"
      />
      <AppButton
        :icon="PhPlay"
        :label="pine.status === 'running' ? t('pine.editor.running') : t('pine.editor.run')"
        variant="primary"
        :disabled="pine.status === 'running' || pine.source.trim().length === 0"
        testid="script-run"
        @click="onRunClick"
      />
      <AppButton
        :icon="PhDotsThreeVertical"
        :tooltip="t('pine.editor.moreActions')"
        variant="ghost"
        :active="_moreOpen"
        testid="script-more"
        @click="_moreOpen = !_moreOpen"
      />
      <AppButton
        :icon="PhX"
        :tooltip="t('pine.editor.closeEditor')"
        variant="ghost"
        testid="pine-editor-close"
        @click="emit('close')"
      />
      <template v-if="_moreOpen">
        <button
          type="button"
          class="fixed inset-0 z-40 h-full w-full cursor-default"
          :aria-label="t('pine.editor.closeActionsMenu')"
          data-testid="script-more-backdrop"
          @click="_moreOpen = false"
        />
        <div
          class="absolute top-full right-0 z-50 mt-1 flex max-h-[70dvh] w-72 max-w-[calc(100vw-1rem)] flex-col gap-1 overflow-y-auto rounded-md border border-border bg-surface p-2 shadow-lg"
          data-testid="script-more-menu"
        >
          <label class="flex flex-col gap-1 text-body text-muted">
            {{ t("pine.editor.scriptName") }}
            <input
              type="text"
              class="w-full rounded-md border border-border bg-surface-muted px-1.5 py-1.5 text-body text-fg"
              :value="pine.name"
              data-testid="script-name"
              :aria-label="t('pine.editor.scriptName')"
              @input="onName"
            />
          </label>
          <AppButton
            class="w-full justify-start"
            :icon="PhFolderOpen"
            :label="t('pine.editor.openFile')"
            testid="script-open-file"
            @click="onMenuOpenFile"
          />
          <AppButton
            class="w-full justify-start"
            :icon="PhFloppyDisk"
            :label="t('pine.editor.save')"
            :disabled="!pine.dirty && pine.activeId !== undefined"
            testid="script-save"
            @click="onMenuSave"
          />
          <AppButton
            v-if="pine.activeId !== undefined"
            class="w-full justify-start"
            :icon="PhCopy"
            :label="t('pine.editor.saveAsCopy')"
            testid="script-save-as"
            @click="onMenuSaveAs"
          />
          <AppButton
            class="w-full justify-start"
            :icon="PhFilePlus"
            :label="t('pine.editor.newScript')"
            testid="script-new"
            @click="onMenuNew"
          />
          <AppButton
            v-if="pine.activeId !== undefined"
            class="w-full justify-start"
            :icon="PhTrash"
            :label="t('pine.editor.deleteScript')"
            variant="danger"
            testid="script-delete"
            @click="onMenuDelete"
          />
          <AppButton
            class="w-full justify-start"
            :icon="PhSlidersHorizontal"
            :label="t('pine.editor.inputs')"
            :active="_inputsOpen"
            :disabled="pine.inputs.length === 0"
            testid="inputs-toggle"
            @click="onMenuInputs"
          />
          <AppButton
            class="w-full justify-start"
            :icon="PhBug"
            :label="t('pine.editor.debug')"
            :active="_debugOpen"
            :disabled="pine.source.trim().length === 0"
            testid="debug-toggle"
            @click="onMenuDebug"
          />
          <span
            v-if="_result?.meta"
            class="px-1 pt-1 text-label text-muted"
            data-testid="script-meta"
          >
            {{ _result.meta.kind }} · {{ _result.meta.title }}
          </span>
        </div>
      </template>
    </header>
    <header v-else class="flex flex-wrap items-center gap-1.5">
      <div class="relative min-w-0">
        <button
          type="button"
          class="flex min-h-9 max-w-64 items-center gap-1.5 rounded-md border border-border bg-surface-muted px-1.5 py-1.5 text-body text-fg"
          :aria-label="t('pine.editor.openScript')"
          aria-haspopup="menu"
          :aria-expanded="_pickerOpen"
          data-testid="script-picker"
          @click="_pickerOpen = !_pickerOpen"
        >
          <span class="min-w-0 flex-1 truncate text-left">{{ _pickerLabel }}</span>
          <PhCaretDown :size="14" class="shrink-0" aria-hidden="true" />
        </button>
        <template v-if="_pickerOpen">
          <button
            type="button"
            class="fixed inset-0 z-40 h-full w-full cursor-default"
            :aria-label="t('pine.editor.closeScriptList')"
            data-testid="script-picker-backdrop"
            @click="_pickerOpen = false"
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
              @click="onPickNew"
            >
              <span class="min-w-0 flex-1 truncate">{{ t("pine.editor.newScript") }}</span>
            </button>
            <template v-if="pine.scripts.length > 0">
              <p
                class="px-2 pt-2 pb-0.5 text-caption font-medium tracking-label text-muted uppercase"
              >
                {{ t("pine.editor.savedGroup") }}
              </p>
              <button
                v-for="script in pine.scripts"
                :key="script.id"
                type="button"
                class="script-picker-row"
                :data-testid="`script-picker-item-${script.id}`"
                role="menuitem"
                @click="onPickSaved(script.id)"
              >
                <PhCrosshair
                  v-if="_savedKinds.get(script.id) === 'strategy'"
                  :size="15"
                  class="shrink-0 text-muted"
                  :title="kindLabel('strategy')"
                  aria-hidden="true"
                />
                <PhChartLine
                  v-else-if="_savedKinds.get(script.id) === 'indicator'"
                  :size="15"
                  class="shrink-0 text-muted"
                  :title="kindLabel('indicator')"
                  aria-hidden="true"
                />
                <span class="min-w-0 flex-1 truncate">{{ script.name }}</span>
                <span v-if="_savedKinds.get(script.id)" class="sr-only">
                  {{ kindLabel(_savedKinds.get(script.id)) }}
                </span>
                <PhCheck v-if="script.id === pine.activeId" :size="16" aria-hidden="true" />
              </button>
            </template>
            <p
              class="px-2 pt-2 pb-0.5 text-caption font-medium tracking-label text-muted uppercase"
            >
              {{ t("pine.editor.samplesGroup") }}
            </p>
            <button
              v-for="sample in SAMPLE_SCRIPTS"
              :key="sample.id"
              type="button"
              class="script-picker-row"
              :data-testid="`script-picker-sample-${sample.id}`"
              role="menuitem"
              @click="onPickSample(sample.id)"
            >
              <PhCrosshair
                v-if="_sampleKinds.get(sample.id) === 'strategy'"
                :size="15"
                class="shrink-0 text-muted"
                :title="kindLabel('strategy')"
                aria-hidden="true"
              />
              <PhChartLine
                v-else-if="_sampleKinds.get(sample.id) === 'indicator'"
                :size="15"
                class="shrink-0 text-muted"
                :title="kindLabel('indicator')"
                aria-hidden="true"
              />
              <span class="min-w-0 flex-1 truncate">{{ sample.name }}</span>
              <span v-if="_sampleKinds.get(sample.id)" class="sr-only">
                {{ kindLabel(_sampleKinds.get(sample.id)) }}
              </span>
            </button>
            <p
              class="px-2 pt-2 pb-0.5 text-caption font-medium tracking-label text-muted uppercase"
            >
              {{ t("pine.editor.freePackGroup") }}
            </p>
            <button
              v-for="packScript in FREE_PACK_SCRIPTS"
              :key="packScript.id"
              type="button"
              class="script-picker-row script-picker-row--stacked"
              :data-testid="`script-picker-sample-${packScript.id}`"
              role="menuitem"
              @click="onPickSample(packScript.id)"
            >
              <span class="flex w-full min-w-0 items-center gap-2">
                <PhCrosshair
                  v-if="_packKinds.get(packScript.id) === 'strategy'"
                  :size="15"
                  class="shrink-0 text-muted"
                  :title="kindLabel('strategy')"
                  aria-hidden="true"
                />
                <PhChartLine
                  v-else-if="_packKinds.get(packScript.id) === 'indicator'"
                  :size="15"
                  class="shrink-0 text-muted"
                  :title="kindLabel('indicator')"
                  aria-hidden="true"
                />
                <span class="min-w-0 flex-1 truncate">{{ packScript.name }}</span>
                <span v-if="_packKinds.get(packScript.id)" class="sr-only">
                  {{ kindLabel(_packKinds.get(packScript.id)) }}
                </span>
              </span>
              <span class="script-picker-detail">{{ packDetail(packScript) }}</span>
            </button>
          </div>
        </template>
      </div>
      <input
        type="text"
        class="w-52 rounded-md border border-border bg-surface-muted px-1.5 py-1.5 text-body text-fg"
        :value="pine.name"
        data-testid="script-name"
        :aria-label="t('pine.editor.scriptName')"
        @input="onName"
      />
      <input
        ref="_fileInput"
        type="file"
        class="hidden"
        :accept="PINE_FILE_ACCEPT"
        data-testid="script-open-file-input"
        :aria-label="t('pine.editor.openFileInput')"
        @change="onFilePicked"
      />
      <AppButton
        :icon="PhFolderOpen"
        :label="t('pine.editor.openFile')"
        testid="script-open-file"
        @click="onOpenFile"
      />
      <AppButton
        :icon="PhFloppyDisk"
        :label="t('pine.editor.save')"
        :disabled="!pine.dirty && pine.activeId !== undefined"
        testid="script-save"
        @click="onSave"
      />
      <AppButton
        v-if="pine.activeId !== undefined"
        :icon="PhCopy"
        :label="t('pine.editor.saveAsCopy')"
        testid="script-save-as"
        @click="onSaveAs"
      />
      <AppButton
        v-if="pine.activeId !== undefined"
        :icon="PhTrash"
        :tooltip="t('pine.editor.deleteScript')"
        variant="ghost"
        testid="script-delete"
        @click="onRemove"
      />
      <AppButton
        :icon="PhFilePlus"
        :tooltip="t('pine.editor.newScript')"
        variant="ghost"
        testid="script-new"
        @click="pine.newDraft()"
      />
      <span class="flex-1" />
      <span v-if="_result?.meta" class="text-label text-muted" data-testid="script-meta">
        {{ _result.meta.kind }} · {{ _result.meta.title }}
      </span>
      <AppButton
        :icon="PhSlidersHorizontal"
        :label="t('pine.editor.inputs')"
        :active="_inputsOpen"
        :disabled="pine.inputs.length === 0"
        testid="inputs-toggle"
        @click="_inputsOpen = !_inputsOpen"
      />
      <AppButton
        :icon="PhBug"
        :label="t('pine.editor.debug')"
        :active="_debugOpen"
        :disabled="pine.source.trim().length === 0"
        testid="debug-toggle"
        @click="_debugOpen = !_debugOpen"
      />
      <AppButton
        :icon="PhPlay"
        :label="pine.status === 'running' ? t('pine.editor.running') : t('pine.editor.run')"
        variant="primary"
        :disabled="pine.status === 'running' || pine.source.trim().length === 0"
        testid="script-run"
        @click="onRunClick"
      />
      <AppButton
        v-if="props.overlay"
        :icon="PhX"
        :tooltip="t('pine.editor.closeEditor')"
        variant="ghost"
        testid="pine-editor-close"
        @click="emit('close')"
      />
    </header>

    <div class="flex items-center gap-1 text-label text-muted" data-testid="closed-candles-note">
      <span>{{ t("pine.editor.closedCandlesShort") }}</span>
      <button
        type="button"
        class="shrink-0 rounded-full p-0.5 text-muted outline-none hover:text-fg focus-visible:ring-1 focus-visible:ring-accent"
        data-testid="closed-candles-info"
        :aria-label="t('pine.editor.closedCandlesAbout')"
        @click="openExecutionInfo"
      >
        <PhInfo :size="12" aria-hidden="true" />
      </button>
    </div>

    <div
      class="flex items-start gap-2 max-[1100px]:flex-col"
      :class="_compactHeader ? 'min-h-0 flex-1' : ''"
    >
      <!-- Editor and console are one docked panel: code on top, the
           console as the panel's bottom strip, nothing between them.
           The panel owns the frame, so the editor renders unframed
           and the console strip carries only the seam line. The
           run/status lines stay below the whole panel. -->
      <div
        class="flex min-w-0 flex-1 flex-col overflow-hidden rounded-[var(--radius-card)] border border-border max-[1100px]:w-full"
        :class="_compactHeader ? 'min-h-0 max-[1100px]:h-full' : ''"
      >
        <div :class="_compactHeader ? 'flex min-h-0 flex-1 flex-col' : ''">
          <CodeEditor
            ref="_editor"
            :model-value="pine.source"
            :theme="settings.editorTheme"
            :errors="_errors"
            :breakpoints="pine.breakpoints"
            :halt-line="pine.debugHalt?.line ?? undefined"
            :height="props.overlay ? 320 : _dockHeightPx"
            :fill-height="_compactHeader"
            :framed="false"
            @update:model-value="pine.setSource"
            @cursor="onCursor"
            @toggle-breakpoint="pine.toggleBreakpoint"
          />
        </div>
        <PineConsole
          :model="_consoleModel"
          :logs-total="_result?.logsTotal ?? 0"
          :logs-capped="_result?.logsCapped ?? false"
          :logs-cap="MAX_PINE_LOG_ENTRIES"
          :open="_consoleOpen"
          @update:open="_consoleOpen = $event"
          @jump="jumpToError"
        />
      </div>
      <div
        v-if="_inputsOpen && pine.inputs.length > 0"
        class="max-h-[280px] w-72 shrink-0 overflow-auto rounded-[var(--radius-card)] border border-border bg-surface-muted p-2 max-[1100px]:max-h-80 max-[1100px]:w-full"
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

    <p v-if="_dragActive" class="text-label text-accent" data-testid="script-drop-hint">
      {{ t("pine.editor.dropHint") }}
    </p>
    <p
      v-if="_openError"
      class="text-label text-danger"
      role="alert"
      data-testid="script-open-error"
    >
      {{ _openError }}
    </p>
    <p v-if="pine.error" class="text-label text-danger" role="alert">{{ pine.error }}</p>
    <p
      v-if="pine.capRefusedPane !== undefined && pine.capRefusedPane === pine.targetPane"
      class="text-label text-muted"
      role="status"
      data-testid="editor-cap-notice"
    >
      {{ t("pine.editor.capNotice", { max: MAX_INDICATOR_PANES }) }}
    </p>
    <p v-if="_result?.drawingsCapped" class="text-label text-muted" data-testid="drawings-capped">
      {{
        t("pine.editor.drawingsCapped", { max: MAX_SCRIPT_DRAWINGS, total: _result.drawingsTotal })
      }}
    </p>
    <footer
      class="flex items-center gap-x-3 gap-y-1 text-caption text-muted max-[1100px]:flex-wrap"
    >
      <span>
        {{ t("pine.editor.runsOn") }} <span class="text-fg">{{ _runLabel }}</span>
        {{ t("pine.editor.runsOnNote") }}
      </span>
      <span v-if="_result" class="numeric">
        {{ t("pine.editor.bars", _result.barsProcessed) }} ·
        {{ t("pine.editor.elapsedMs", { ms: _result.elapsedMs }) }}
      </span>
      <span v-if="_errorCount > 0" class="text-danger">{{
        t("pine.editor.errors", _errorCount)
      }}</span>
      <span v-if="_warningCount > 0">{{ t("pine.editor.warnings", _warningCount) }}</span>
      <span class="flex-1" />
      <span class="numeric">{{
        t("pine.editor.cursorPosition", { line: _cursorLine, col: _cursorCol })
      }}</span>
      <div ref="_themeAnchor" class="relative">
        <AppButton
          :icon="PhPalette"
          :label="settings.editorTheme.label"
          variant="ghost"
          testid="theme-picker-button"
          @click="onToggleThemePicker"
        />
        <div
          v-if="_themeOpen"
          class="absolute right-0 bottom-full z-10 mb-1 w-52 rounded-md border border-border bg-surface p-1 shadow-lg"
          :style="{ transform: `translateX(${_themePanelShiftPx}px)` }"
          data-testid="theme-picker"
        >
          <button
            v-for="theme in EDITOR_THEMES"
            :key="theme.id"
            type="button"
            class="flex min-h-9 w-full items-center gap-2 rounded px-1.5 py-1.5 text-left text-body hover:bg-surface-muted max-[1100px]:min-h-11"
            :class="theme.id === settings.editorThemeId ? 'text-accent' : 'text-fg'"
            :data-testid="`theme-option-${theme.id}`"
            @click="pickTheme(theme.id)"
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

    <section
      v-if="_executionInfoOpen"
      class="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3"
      role="dialog"
      aria-modal="true"
      data-testid="editor-execution-info-dialog"
      :aria-label="t('pine.editor.closedCandlesTitle')"
      @click.self="closeExecutionInfo"
      @keydown.escape="closeExecutionInfo"
    >
      <div
        class="flex w-full max-w-sm flex-col gap-2 rounded-[var(--radius-card)] border border-border bg-surface p-4 shadow-lg"
      >
        <div class="flex items-center gap-2">
          <PhInfo :size="16" aria-hidden="true" class="shrink-0 text-accent" />
          <h4 class="min-w-0 flex-1 truncate text-body font-semibold">
            {{ t("pine.editor.closedCandlesTitle") }}
          </h4>
          <button
            ref="_executionInfoCloseButton"
            type="button"
            class="inline-flex min-h-8 min-w-8 shrink-0 items-center justify-center rounded border border-border px-1.5 py-1 text-label text-muted outline-none focus:border-accent"
            data-testid="editor-execution-info-close"
            :aria-label="t('pine.editor.closedCandlesClose')"
            @click="closeExecutionInfo"
          >
            <PhX :size="14" aria-hidden="true" />
          </button>
        </div>
        <p class="text-body leading-relaxed text-muted">
          {{ t("pine.editor.closedCandlesNote") }}
        </p>
      </div>
    </section>
  </section>
</template>

<style scoped>
/* The compact header is a chrome row, so its buttons sit at the
   compact step of the button scale instead of the 44px phone floor
   AppButton applies on its own: the row costs the editor 32px of
   height, and the picker keeps the width the icon buttons give back.
   Same scoped-override mechanism as the layout toolbar. */
.editor-compact-header :deep(.app-button) {
  height: 32px;
  min-height: 32px;
  min-width: 32px;
  padding-top: 0;
  padding-bottom: 0;
  padding-left: 0.375rem;
  padding-right: 0.375rem;
}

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

@media (max-width: 1100px) {
  .script-picker-row {
    min-height: 44px;
  }
}

/* The dock handle follows the bottom panel's handle shape: a slim
   bar whose centred grip lights up on hover, focus and drag.
   touch-action stays off so a drag is never stolen by scrolling. */
.editor-dock-handle {
  display: flex;
  height: 16px;
  flex: none;
  align-items: center;
  justify-content: center;
  cursor: row-resize;
  touch-action: none;
  user-select: none;
  -webkit-touch-callout: none;
}

.editor-dock-grip {
  width: 24px;
  height: 2px;
  border-radius: 999px;
  background: var(--color-border);
}

.editor-dock-handle:hover .editor-dock-grip,
.editor-dock-handle:focus-visible .editor-dock-grip,
.editor-dock-handle.is-dragging .editor-dock-grip {
  background: var(--color-accent);
}

.editor-dock-handle:focus-visible {
  outline: 2px solid var(--color-accent);
  outline-offset: -2px;
}
</style>
