<script setup lang="ts">
import {
  PhBug,
  PhCopy,
  PhDotsThreeVertical,
  PhFilePlus,
  PhFloppyDisk,
  PhFolderOpen,
  PhInfo,
  PhPlay,
  PhSlidersHorizontal,
  PhTrash,
  PhUploadSimple,
  PhX,
} from '@phosphor-icons/vue'
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import { timeframeMs } from '@dachart/shared/candle-helpers.js'
import {
  findIdenticalStudy,
  LEGACY_STUDY_ID,
  panelStudyCount,
  studiesOfPane,
} from '@dachart/shared/layout.js'
import { toPropertyOverrideRecord } from '@dachart/shared/tester-properties.js'
import {
  MAX_PINE_LOG_ENTRIES,
  MAX_SCRIPT_DRAWINGS,
  PINE_PROTOCOL_VERSION,
  toPineTimeframe,
} from '@dachart/shared/pine.js'
import { type PineInputValue } from '@dachart/shared/pine-input-value.type.js'
import { type PineDebugRequest } from '@dachart/shared/pine-debug-request.interface.js'
import { type PineRunRequest } from '@dachart/shared/pine-run-request.interface.js'
import { type PublicationView } from '@dachart/shared/publication-view.interface.js'
import { ANALYTICS_EVENT, trackAnalyticsEvent } from '../analytics'
import { libraryHref } from '../api/community-client'
import { useLayoutMode } from '../composables/use-layout-mode'
import { useScriptFileOps } from '../composables/use-script-file-ops'
import {
  clampEditorDockHeightPx,
  EDITOR_DOCK_DEFAULT_HEIGHT_PX,
  EDITOR_DOCK_KEY_STEP_PX,
  editorDockDragMaxPx,
} from '../pine/editor-dock-height'
import { editorTargetSnapshot, shouldRerunForTargetChange } from '../pine/editor-rerun'
import { MAX_INDICATOR_PANES } from '../pine/build-sub-pane-stack'
import { PINE_FILE_ACCEPT } from '../pine/open-file'
import { buildConsoleModel } from '../pine/pine-console'
import { buildGraphicsItems } from '../pine/script-graphics'
import { type PineConsoleModel } from '../pine/pine-console-model.interface.js'
import { strategyEntryKey } from '../pine/active-strategy'
import { closedRunCandles } from '../pine/replay'
import { useActiveStrategyStore } from '../stores/active-strategy-store'
import { useAuthStore } from '../stores/auth-store'
import { useCommunityStore } from '../stores/community-store'
import { useLayoutStore } from '../stores/layout-store'
import { useMarketStore } from '../stores/market-store'
import { usePineStore } from '../stores/pine-store'
import { useReplayStore } from '../stores/replay-store'
import { useSettingsStore } from '../stores/settings-store'
import AppButton from './app-button.vue'
import CodeEditor from './code-editor.vue'
import EditorThemePicker from './editor-theme-picker.vue'
import PineConsole from './pine-console.vue'
import PineDebugger from './pine-debugger.vue'
import PublishDialog from './publish-dialog.vue'
import ScriptInputs from './script-inputs.vue'
import ScriptPicker from './script-picker.vue'

interface Props {
  overlay?: boolean
}

const props = withDefaults(defineProps<Props>(), { overlay: false })

const { t } = useI18n()

const emit = defineEmits<{ close: []; applied: [] }>()

const layout = useLayoutStore()
const market = useMarketStore()
const pine = usePineStore()
const replay = useReplayStore()
const settings = useSettingsStore()
const auth = useAuthStore()
const community = useCommunityStore()

const _editor = ref<InstanceType<typeof CodeEditor> | undefined>(undefined)
const {
  fileInput: _fileInput,
  openError: _openError,
  dragActive: _dragActive,
  openFile: onOpenFile,
  onFilePicked,
  onDragOver,
  onDragLeave,
  onDrop,
  save: onSave,
  saveAs: onSaveAs,
  removeScript: onRemove,
} = useScriptFileOps()
const _cursorLine = ref(pine.editorCursor.line)
const _cursorCol = ref(pine.editorCursor.col)
const _inputsOpen = ref(false)
const _moreOpen = ref(false)

// Publishing from the editor: the dialog binds to the script on
// screen, captured when it opens — the script id it publishes under
// and the publication it already has, if any (which switches the
// dialog to its update mode).
const _publishOpen = ref(false)
const _publishScriptId = ref<string | undefined>(undefined)
const _publishScriptName = ref('')
const _publishPublication = ref<PublicationView | undefined>(undefined)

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

const { isDesktop: _isDesktop } = useLayoutMode()

// The overlay on a phone or tablet gets one compact primary row
// (picker, Run, overflow, close); the desktop header below keeps its
// full row of labelled controls. Nothing is removed: the overflow
// menu carries every other action, one extra tap away.
const _compactHeader = computed(() => props.overlay && !_isDesktop.value)

const _debugOpen = ref(false)
let _rerunTimer: ReturnType<typeof setTimeout> | undefined

const _result = computed(() => pine.result)

// Drawing kinds the chart renderer cannot paint, computed with the
// chart's own projection over the run's candles: a kind that cannot
// render is disclosed here, never silently dropped (the linefill
// drop was invisible until the 2026-12-31 sweep found it).
const _unrenderedKinds = computed<readonly string[]>(() => {
  const result = _result.value
  if (!result || result.drawings.length === 0) {
    return []
  }
  const built = buildRequest()
  if (!built) {
    return []
  }
  return buildGraphicsItems(result.drawings, result.fills, result.series, built.request.candles)
    .unrenderedKinds
})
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
  const paneArea = section.closest('main')?.querySelector<HTMLElement>('.pane-area')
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
  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') {
    return
  }
  event.preventDefault()
  const section = _sectionEl.value
  if (!section) {
    return
  }
  const delta = event.key === 'ArrowUp' ? EDITOR_DOCK_KEY_STEP_PX : -EDITOR_DOCK_KEY_STEP_PX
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
    if (result?.errors.some((error) => error.severity === 'error' && error.phase !== 'runtime')) {
      _consoleOpen.value = true
    }
  },
)
const _errorCount = computed(() => _errors.value.filter((e) => e.severity === 'error').length)
const _warningCount = computed(() => _errors.value.filter((e) => e.severity === 'warning').length)

const _targetPaneIndex = computed(() => (pine.targetPane >= 0 ? pine.targetPane : 0))

const _targetPaneState = computed(() => layout.panes[_targetPaneIndex.value])

const _targetSnapshot = computed(() => {
  const pane = _targetPaneState.value
  return pane ? editorTargetSnapshot(_targetPaneIndex.value, pane) : undefined
})

const _runLabel = computed(() => {
  const pane = _targetPaneState.value
  return pane ? `${pane.symbolId} · ${pane.timeframe}` : t('pine.editor.noPane')
})

function onName(event: Event): void {
  pine.setName((event.target as HTMLInputElement).value)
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

function onMenuPublish(): void {
  _moreOpen.value = false
  void onPublish()
}

// Publishing binds to a saved script, so an unsaved draft — or
// unsaved changes to a saved one — is saved first: what publishes is
// exactly what the author sees, under the id the server knows. A
// save that fails keeps the dialog shut (the editor's own error
// line says why) instead of publishing a stale stored version.
async function onPublish(): Promise<void> {
  if (!auth.isAuthenticated) {
    return
  }
  if (pine.activeId === undefined || pine.dirty) {
    await pine.save(auth.accessToken)
  }
  const scriptId = pine.activeId
  if (scriptId === undefined || pine.dirty) {
    return
  }
  _publishPublication.value = await community.publicationForScript(scriptId)
  _publishScriptId.value = scriptId
  _publishScriptName.value = pine.name
  _publishOpen.value = true
}

async function onPublishSubmit(body: {
  scriptId: string
  title: string
  description: string
  symbols: string[]
  licenceNote: string
  originalAuthor?: string
}): Promise<void> {
  const created = await community.publish(body)
  if (created !== undefined) {
    _publishOpen.value = false
    window.location.href = libraryHref(`/script/${created.id}`)
  }
}

async function onPublishUpdate(body: {
  publicationId: string
  releaseNote: string
}): Promise<void> {
  const done = await community.updatePublication(body.publicationId, {
    source: pine.source,
    releaseNote: body.releaseNote,
  })
  if (done) {
    _publishOpen.value = false
    window.location.href = libraryHref(`/script/${body.publicationId}`)
  }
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
  // A run applies as a new study instance on the pane -- unless the
  // pane already carries this exact configuration (same source, same
  // inputs, same tester properties): then the run refreshes that
  // instance instead of stacking a twin the chart cannot show (its
  // plots would land on the first one's, and a strategy twin earns
  // no legend row of its own). Editing the script or changing an
  // input makes the configuration differ, and the run stacks as a
  // genuinely new instance again. The instance id is settled before
  // the run so the result lands under it directly.
  const identical = findIdenticalStudy(studiesOfPane(pane), {
    name: pine.name,
    source: built.request.source,
    inputs: { ...built.request.inputs },
    ...(pine.sessionTesterProperties !== undefined
      ? { testerProperties: { ...pine.sessionTesterProperties } }
      : {}),
  })
  const instanceId = identical?.id ?? crypto.randomUUID()
  pine.clearCapRefusal()
  pine.setTargetPane(built.paneIndex)
  pine.markRunInstance(built.paneIndex, instanceId)
  await pine.runEditor(built.request)
  if (pine.editorStatus !== 'done') {
    return
  }
  // A finished editor run counts even when the panel cap below refuses
  // the study: the visitor did execute a script, which is the usage
  // being measured; the declared kind is the only property sent.
  trackAnalyticsEvent(ANALYTICS_EVENT.scriptRun, {
    kind: pine.result?.meta?.kind === 'strategy' ? 'strategy' : 'indicator',
  })
  const overlay = pine.result?.meta?.overlay === true
  if (identical !== undefined) {
    if (pine.result?.meta?.kind === 'strategy') {
      useActiveStrategyStore().setPick(
        layout.activeId,
        strategyEntryKey(built.paneIndex, identical.id ?? LEGACY_STUDY_ID),
      )
    }
    if (switchToChart) {
      emit('applied')
    }
    return
  }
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
  // A freshly applied strategy becomes the layout's active one:
  // its labels are the ones the chart draws and the tester opens
  // on it, instead of every strategy labelling the chart at once.
  if (pine.result?.meta?.kind === 'strategy') {
    useActiveStrategyStore().setPick(layout.activeId, strategyEntryKey(built.paneIndex, instanceId))
  }
  if (switchToChart) {
    emit('applied')
  }
}

function onRunClick(): void {
  void runNow(true)
}

const _debugBarCount = computed(() => buildRequest()?.request.candles.length ?? 0)
const _debugErrors = computed(() => pine.debugResult?.errors ?? [])

async function dispatchDebug(
  partial: Omit<PineDebugRequest, 'run' | 'breakpoints'>,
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
    void dispatchDebug({ mode: 'breakpoint', skipHits: 0 })
  } else {
    void dispatchDebug({ mode: 'bar', targetBar: 0 })
  }
}

function onDebugContinue(): void {
  const halt = pine.debugHalt
  if (!halt) {
    return
  }
  // Continue from the halt's cursor: hits before its bar are ignored,
  // and the hits already consumed on its bar are passed over.
  void dispatchDebug({ mode: 'breakpoint', fromBar: halt.bar, skipHits: halt.hitsOnBar })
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
  void dispatchDebug({ mode: 'bar', targetBar: halt.midBar ? halt.bar : halt.bar + 1 }, false)
}

function onDebugRunToBar(bar: number): void {
  void dispatchDebug({ mode: 'bar', targetBar: bar })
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
  if (pine.editorStatus === 'done' || pine.editorStatus === 'failed') {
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
  if (pine.editorStatus === 'done' || pine.editorStatus === 'failed') {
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
      <ScriptPicker variant="compact" />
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
        :label="pine.editorStatus === 'running' ? t('pine.editor.running') : t('pine.editor.run')"
        variant="primary"
        :disabled="pine.editorStatus === 'running' || pine.source.trim().length === 0"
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
            {{ t('pine.editor.scriptName') }}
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
            v-if="auth.isAuthenticated"
            class="w-full justify-start"
            :icon="PhUploadSimple"
            :label="t('community.publishAction')"
            :disabled="pine.source.trim().length === 0"
            testid="script-publish"
            @click="onMenuPublish"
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
      <ScriptPicker variant="full" />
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
        v-if="auth.isAuthenticated"
        :icon="PhUploadSimple"
        :label="t('community.publishAction')"
        :disabled="pine.source.trim().length === 0"
        testid="script-publish"
        @click="onPublish"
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
        :label="pine.editorStatus === 'running' ? t('pine.editor.running') : t('pine.editor.run')"
        variant="primary"
        :disabled="pine.editorStatus === 'running' || pine.source.trim().length === 0"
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

    <!-- The one-line invitation the first screen was missing: the
         editor runs Pine, and this says so where a visitor who
         opened the editor to look cannot miss it. -->
    <p class="text-body text-muted" data-testid="paste-own-script-hint">
      {{ t('pine.editor.pasteOwnScript') }}
    </p>

    <div class="flex items-center gap-1 text-label text-muted" data-testid="closed-candles-note">
      <span>{{ t('pine.editor.closedCandlesShort') }}</span>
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
      {{ t('pine.editor.dropHint') }}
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
      {{ t('pine.editor.capNotice', { max: MAX_INDICATOR_PANES }) }}
    </p>
    <p v-if="_result?.drawingsCapped" class="text-label text-muted" data-testid="drawings-capped">
      {{
        t('pine.editor.drawingsCapped', { max: MAX_SCRIPT_DRAWINGS, total: _result.drawingsTotal })
      }}
    </p>
    <p
      v-if="_unrenderedKinds.length > 0"
      class="text-label text-muted"
      data-testid="unrendered-kinds"
    >
      {{ t('pine.editor.unrenderedKinds', { kinds: _unrenderedKinds.join(', ') }) }}
    </p>
    <footer
      class="flex items-center gap-x-3 gap-y-1 text-caption text-muted max-[1100px]:flex-wrap"
    >
      <span>
        {{ t('pine.editor.runsOn') }} <span class="text-fg">{{ _runLabel }}</span>
        {{ t('pine.editor.runsOnNote') }}
      </span>
      <span v-if="_result" class="numeric">
        {{ t('pine.editor.bars', _result.barsProcessed) }} ·
        {{ t('pine.editor.elapsedMs', { ms: _result.elapsedMs }) }}
      </span>
      <span v-if="_errorCount > 0" class="text-danger">{{
        t('pine.editor.errors', _errorCount)
      }}</span>
      <span v-if="_warningCount > 0">{{ t('pine.editor.warnings', _warningCount) }}</span>
      <span class="flex-1" />
      <span class="numeric">{{
        t('pine.editor.cursorPosition', { line: _cursorLine, col: _cursorCol })
      }}</span>
      <EditorThemePicker />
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
            {{ t('pine.editor.closedCandlesTitle') }}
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
          {{ t('pine.editor.closedCandlesNote') }}
        </p>
      </div>
    </section>

    <PublishDialog
      v-if="_publishOpen && _publishScriptId !== undefined"
      :script-id="_publishScriptId"
      :script-name="_publishScriptName"
      :publication="_publishPublication"
      @close="_publishOpen = false"
      @publish="onPublishSubmit"
      @update="onPublishUpdate"
    />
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
