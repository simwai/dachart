<script setup lang="ts">
import {
  PhBug,
  PhCopy,
  PhDotsThreeVertical,
  PhFilePlus,
  PhFloppyDisk,
  PhFolderOpen,
  PhPalette,
  PhPlay,
  PhSlidersHorizontal,
  PhTrash,
  PhWarningCircle,
  PhX,
} from "@phosphor-icons/vue"
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from "vue"

import { timeframeMs } from "../../shared/candle.js"
import { panelStudyCount, studiesOfPane } from "../../shared/layout.js"
import {
  MAX_SCRIPT_DRAWINGS,
  PINE_PROTOCOL_VERSION,
  toPineTimeframe,
  type PineDebugRequest,
  type PineInputValue,
  type PineRunRequest,
} from "../../shared/pine.js"
import { useLayoutMode } from "../composables/use-layout-mode"
import { anchoredPanelShiftPx } from "../pine/anchored-panel"
import { EDITOR_THEMES } from "../pine/editor-themes"
import { MAX_INDICATOR_PANES } from "../pine/sub-pane-stack"
import { PINE_FILE_ACCEPT, readPineFile } from "../pine/open-file"
import { closedRunCandles } from "../pine/replay"
import { SAMPLE_SCRIPTS } from "../pine/sample-scripts"
import { useAuthStore } from "../stores/auth-store"
import { useLayoutStore } from "../stores/layout-store"
import { useMarketStore } from "../stores/market-store"
import { usePineStore } from "../stores/pine-store"
import { useReplayStore } from "../stores/replay-store"
import { useSettingsStore } from "../stores/settings-store"
import AppButton from "./app-button.vue"
import CodeEditor from "./code-editor.vue"
import PineDebugger from "./pine-debugger.vue"
import ScriptInputs from "./script-inputs.vue"

interface Props {
  overlay?: boolean
}

const props = withDefaults(defineProps<Props>(), { overlay: false })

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
const _errorCount = computed(() => _errors.value.filter((e) => e.severity === "error").length)
const _warningCount = computed(() => _errors.value.filter((e) => e.severity === "warning").length)

const _targetPaneState = computed(() => {
  const index = pine.targetPane >= 0 ? pine.targetPane : 0
  return layout.panes[index]
})

const _runLabel = computed(() => {
  const pane = _targetPaneState.value
  return pane ? `${pane.symbolId} · ${pane.timeframe}` : "no pane"
})

const _pickerValue = computed(() => pine.activeId ?? "")

function onPicker(event: Event): void {
  const value = (event.target as HTMLSelectElement).value
  if (value.startsWith("sample:")) {
    const sample = SAMPLE_SCRIPTS.find((entry) => entry.id === value.slice("sample:".length))
    if (sample) {
      pine.newDraft(sample.source, sample.name)
    }
    return
  }
  if (value === "new") {
    pine.newDraft()
    return
  }
  pine.selectScript(value)
}

function onName(event: Event): void {
  pine.setName((event.target as HTMLInputElement).value)
}

async function onSave(): Promise<void> {
  const token = auth.accessToken
  if (token) {
    await pine.save(token)
  }
}

async function onSaveAs(): Promise<void> {
  const token = auth.accessToken
  if (token) {
    await pine.saveAs(token)
  }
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
  const token = auth.accessToken
  if (token) {
    await pine.remove(token)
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

watch(
  () => {
    const pane = _targetPaneState.value
    return pane ? `${pane.source}|${pane.symbolId}|${pane.timeframe}` : ""
  },
  () => {
    if (pine.status === "done" || pine.status === "failed") {
      scheduleRun()
    }
  },
)

onUnmounted(() => {
  if (_rerunTimer) {
    clearTimeout(_rerunTimer)
  }
})
</script>

<template>
  <section
    :class="[
      props.overlay
        ? 'pine-editor-overlay fixed inset-0 z-40 flex flex-col gap-1 overflow-y-auto bg-surface p-3 max-[768px]:pb-[var(--phone-tab-bar-reserve)]'
        : 'flex flex-col gap-2 rounded-[var(--radius-card)] border border-border bg-surface p-2',
      _dragActive ? 'outline-2 outline-accent outline-dashed' : '',
    ]"
    data-testid="pine-editor"
    :data-drag-active="_dragActive || undefined"
    :aria-label="props.overlay ? 'Pine editor overlay' : undefined"
    @dragover.prevent="onDragOver"
    @dragleave="onDragLeave"
    @drop.prevent="onDrop"
  >
    <header v-if="_compactHeader" class="relative flex items-center gap-1.5">
      <select
        class="min-w-0 flex-1 rounded-md border border-border bg-surface-muted px-1.5 py-1.5 text-[13px] text-fg"
        :value="_pickerValue"
        data-testid="script-picker"
        aria-label="Open script"
        @change="onPicker"
      >
        <option value="" disabled>Open script…</option>
        <option value="new">New script</option>
        <optgroup v-if="pine.scripts.length > 0" label="Saved">
          <option v-for="script in pine.scripts" :key="script.id" :value="script.id">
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
        ref="_fileInput"
        type="file"
        class="hidden"
        :accept="PINE_FILE_ACCEPT"
        data-testid="script-open-file-input"
        aria-label="Open a Pine script file"
        @change="onFilePicked"
      />
      <AppButton
        :icon="PhPlay"
        :label="pine.status === 'running' ? 'Running…' : 'Run'"
        variant="primary"
        :disabled="pine.status === 'running' || pine.source.trim().length === 0"
        testid="script-run"
        @click="onRunClick"
      />
      <AppButton
        :icon="PhDotsThreeVertical"
        tooltip="More actions"
        variant="ghost"
        :active="_moreOpen"
        testid="script-more"
        @click="_moreOpen = !_moreOpen"
      />
      <AppButton
        :icon="PhX"
        tooltip="Close Pine editor"
        variant="ghost"
        testid="pine-editor-close"
        @click="emit('close')"
      />
      <template v-if="_moreOpen">
        <button
          type="button"
          class="fixed inset-0 z-40 h-full w-full cursor-default"
          aria-label="Close actions menu"
          data-testid="script-more-backdrop"
          @click="_moreOpen = false"
        />
        <div
          class="absolute top-full right-0 z-50 mt-1 flex max-h-[70dvh] w-72 max-w-[calc(100vw-1rem)] flex-col gap-1 overflow-y-auto rounded-md border border-border bg-surface p-2 shadow-lg"
          data-testid="script-more-menu"
        >
          <label class="flex flex-col gap-1 text-[13px] text-muted">
            Script name
            <input
              type="text"
              class="w-full rounded-md border border-border bg-surface-muted px-1.5 py-1.5 text-[13px] text-fg"
              :value="pine.name"
              data-testid="script-name"
              aria-label="Script name"
              @input="onName"
            />
          </label>
          <AppButton
            class="w-full justify-start"
            :icon="PhFolderOpen"
            label="Open file"
            testid="script-open-file"
            @click="onMenuOpenFile"
          />
          <AppButton
            class="w-full justify-start"
            :icon="PhFloppyDisk"
            label="Save"
            :disabled="!pine.dirty && pine.activeId !== undefined"
            testid="script-save"
            @click="onMenuSave"
          />
          <AppButton
            v-if="pine.activeId !== undefined"
            class="w-full justify-start"
            :icon="PhCopy"
            label="Save as copy"
            testid="script-save-as"
            @click="onMenuSaveAs"
          />
          <AppButton
            class="w-full justify-start"
            :icon="PhFilePlus"
            label="New script"
            testid="script-new"
            @click="onMenuNew"
          />
          <AppButton
            v-if="pine.activeId !== undefined"
            class="w-full justify-start"
            :icon="PhTrash"
            label="Delete script"
            variant="danger"
            testid="script-delete"
            @click="onMenuDelete"
          />
          <AppButton
            class="w-full justify-start"
            :icon="PhSlidersHorizontal"
            label="Inputs"
            :active="_inputsOpen"
            :disabled="pine.inputs.length === 0"
            testid="inputs-toggle"
            @click="onMenuInputs"
          />
          <AppButton
            class="w-full justify-start"
            :icon="PhBug"
            label="Debug"
            :active="_debugOpen"
            :disabled="pine.source.trim().length === 0"
            testid="debug-toggle"
            @click="onMenuDebug"
          />
          <span
            v-if="_result?.meta"
            class="px-1 pt-1 text-[12px] text-muted"
            data-testid="script-meta"
          >
            {{ _result.meta.kind }} · {{ _result.meta.title }}
          </span>
        </div>
      </template>
    </header>
    <header v-else class="flex flex-wrap items-center gap-1.5">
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
          <option v-for="script in pine.scripts" :key="script.id" :value="script.id">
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
      <input
        ref="_fileInput"
        type="file"
        class="hidden"
        :accept="PINE_FILE_ACCEPT"
        data-testid="script-open-file-input"
        aria-label="Open a Pine script file"
        @change="onFilePicked"
      />
      <AppButton
        :icon="PhFolderOpen"
        label="Open file"
        testid="script-open-file"
        @click="onOpenFile"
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
        :icon="PhCopy"
        label="Save as copy"
        testid="script-save-as"
        @click="onSaveAs"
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
        @click="onRunClick"
      />
      <AppButton
        v-if="props.overlay"
        :icon="PhX"
        tooltip="Close Pine editor"
        variant="ghost"
        testid="pine-editor-close"
        @click="emit('close')"
      />
    </header>

    <div
      class="flex items-start gap-2 max-[1100px]:flex-col"
      :class="_compactHeader ? 'min-h-0 flex-1' : ''"
    >
      <div
        class="min-w-0 flex-1 max-[1100px]:w-full"
        :class="_compactHeader ? 'flex min-h-0 flex-col max-[1100px]:h-full' : ''"
      >
        <CodeEditor
          ref="_editor"
          :model-value="pine.source"
          :theme="settings.editorTheme"
          :errors="_errors"
          :breakpoints="pine.breakpoints"
          :halt-line="pine.debugHalt?.line ?? undefined"
          :height="props.overlay ? 320 : 280"
          :fill-height="_compactHeader"
          @update:model-value="pine.setSource"
          @cursor="onCursor"
          @toggle-breakpoint="pine.toggleBreakpoint"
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

    <div v-if="_errors.length > 0" class="flex flex-col gap-0.5" data-testid="script-errors">
      <button
        v-for="(error, index) in _errors"
        :key="index"
        type="button"
        class="flex items-center gap-1.5 rounded px-1 py-0.5 text-left text-[12px] hover:bg-surface-muted max-[1100px]:min-h-11"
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

    <p v-if="_dragActive" class="text-[12px] text-accent" data-testid="script-drop-hint">
      Drop a .pine or .txt file to open it as a new script.
    </p>
    <p
      v-if="_openError"
      class="text-[12px] text-danger"
      role="alert"
      data-testid="script-open-error"
    >
      {{ _openError }}
    </p>
    <p v-if="pine.error" class="text-[12px] text-danger" role="alert">{{ pine.error }}</p>
    <p
      v-if="pine.capRefusedPane !== undefined && pine.capRefusedPane === pine.targetPane"
      class="text-[12px] text-muted"
      role="status"
      data-testid="editor-cap-notice"
    >
      Maximum of {{ MAX_INDICATOR_PANES }} indicator panes reached
    </p>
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

    <footer class="flex items-center gap-x-3 gap-y-1 text-[11px] text-muted max-[1100px]:flex-wrap">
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
            class="flex w-full items-center gap-2 rounded px-1.5 py-1.5 text-left text-[13px] hover:bg-surface-muted max-[1100px]:min-h-11"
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
  </section>
</template>
