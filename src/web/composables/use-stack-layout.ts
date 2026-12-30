import {
  computed,
  onBeforeUnmount,
  onMounted,
  onUpdated,
  ref,
  watch,
  type ComputedRef,
  type Ref,
} from "vue"
import { useI18n } from "vue-i18n"

import { studiesOfPane, type PaneState, type PaneStudyInstance } from "../../shared/layout.js"
import { legendRightOffsetPx } from "../pine/legend-layout.js"
import {
  clampStackHeights,
  fillStackHeights,
  fitStackHeightsToTotal,
  rebalanceStackMembership,
  resetStackSplit,
  scaleStackHeightsToTotal,
  transferStackHeight,
  type StackHeightDefaults,
} from "../pine/stack-heights.js"
import { buildSubPaneStack, type SubPaneStack } from "../pine/sub-pane-stack.js"
import { useLayoutStore } from "../stores/layout-store.js"

export interface StackResizePair {
  readonly upper: string
  readonly lower: string
  readonly order: number
}

export interface StackLayout<TInstance extends { study: PaneStudyInstance }> {
  readonly sectionEl: Ref<HTMLElement | undefined>
  readonly chartHeight: ComputedRef<number>
  readonly stackKeys: ComputedRef<readonly string[]>
  readonly subStack: ComputedRef<SubPaneStack>
  readonly stackIndexOf: (key: string) => number
  readonly moveStackKey: (key: string, direction: -1 | 1) => void
  readonly renderedStackKeys: ComputedRef<readonly string[]>
  readonly admittedPanelInstances: ComputedRef<readonly TInstance[]>
  readonly mainLegendInstances: ComputedRef<readonly TInstance[]>
  readonly hasSubPane: ComputedRef<boolean>
  readonly mainStackOrder: ComputedRef<number>
  readonly mainStackIndex: ComputedRef<number>
  readonly fixedOrder: ComputedRef<{ header: number; notice: number }>
  readonly legendRight: ComputedRef<number>
  readonly workbenchStyle: ComputedRef<{ order: number; height?: string; flex?: string }>
  readonly resizePairs: ComputedRef<readonly StackResizePair[]>
  readonly dragUpper: Ref<string | undefined>
  readonly heightOf: (key: string) => number
  readonly pairShare: (pair: StackResizePair) => number
  readonly paneLabel: (key: string) => string
  readonly stackOrderOf: (key: string) => number
  readonly onResizePointerDown: (event: PointerEvent, pair: StackResizePair) => void
  readonly onResizePointerMove: (event: PointerEvent) => void
  readonly onResizePointerUp: (event: PointerEvent) => void
  readonly onResizePointerCancel: (event: PointerEvent) => void
  readonly onResizeKeydown: (event: KeyboardEvent, pair: StackResizePair) => void
  readonly onResizeDblClick: (pair: StackResizePair) => void
  readonly onMainMoveUp: () => void
  readonly onMainMoveDown: () => void
}

export function useStackLayout<TInstance extends { study: PaneStudyInstance }>(options: {
  pane: () => PaneState
  paneIndex: number
  panelInstances: ComputedRef<readonly TInstance[]>
  instances: ComputedRef<readonly TInstance[]>
  instanceKey: (study: PaneStudyInstance) => string
  isPhone: Ref<boolean>
  priceAxisWidth: Ref<number>
}): StackLayout<TInstance> {
  const layout = useLayoutStore()
  const { t } = useI18n()
  const pane = options.pane
  const paneIndex = options.paneIndex
  const panelInstances = options.panelInstances
  const instances = options.instances
  const instanceKey = options.instanceKey
  const isPhone = options.isPhone
  const priceAxisWidth = options.priceAxisWidth

  const sectionEl = ref<HTMLElement | undefined>(undefined)
  const paneHeight = ref(0)
  const stackBudget = ref(0)
  let paneObserver: ResizeObserver | undefined
  const observedChildren = new Set<Element>()

  // The stack lives under a hard total at every size -- the pane
  // column is exactly the stage the view hands it -- so the budget the
  // stack heights are fitted into is what the fixed rows (strip, draw
  // row, notices) leave of the pane. It is measured from the DOM
  // because those rows' heights are their own components' state, not
  // something this pane can compute from its props.
  function measureStackBudget(): void {
    const section = sectionEl.value
    if (!section || paneHeight.value === 0) {
      return
    }
    let fixed = 0
    let flowChildren = 0
    // The stack rows sit one wrapper deeper than the fixed rows: the
    // stack body hands the stack's height to its column, so the walk
    // descends into the column and classifies its children the same
    // way. The wrapper itself counts as nothing -- the seam and gap
    // arithmetic stays exactly what the flat layout's was.
    const visit = (el: HTMLElement): void => {
      const position = getComputedStyle(el).position
      if (position === "fixed" || position === "absolute") {
        return
      }
      if (el.classList.contains("pane-stack-body")) {
        const column = el.querySelector(".pane-stack-column")
        if (column) {
          for (const child of column.children) {
            visit(child as HTMLElement)
          }
        }
        return
      }
      flowChildren += 1
      if (
        el.classList.contains("chart-workbench") ||
        el.classList.contains("pane-subpane") ||
        el.classList.contains("pane-resize-handle")
      ) {
        return
      }
      fixed += el.offsetHeight
    }
    for (const child of section.children) {
      visit(child as HTMLElement)
    }
    const gaps = Math.max(0, flowChildren - 1) * 2
    const budget = Math.floor(paneHeight.value - fixed - gaps)
    if (budget > 0 && Math.abs(budget - stackBudget.value) > 0.5) {
      stackBudget.value = budget
    }
  }

  function observePaneChildren(): void {
    const section = sectionEl.value
    if (!section || !paneObserver) {
      return
    }
    for (const child of section.children) {
      if (!observedChildren.has(child)) {
        observedChildren.add(child)
        paneObserver.observe(child)
      }
    }
  }

  onMounted(() => {
    paneObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.target === sectionEl.value) {
          paneHeight.value = entry.contentRect.height
        }
      }
      measureStackBudget()
    })
    if (sectionEl.value) {
      paneObserver.observe(sectionEl.value)
    }
    observePaneChildren()
    measureStackBudget()
  })

  onUpdated(() => {
    observePaneChildren()
    measureStackBudget()
  })

  onBeforeUnmount(() => {
    paneObserver?.disconnect()
  })

  /**
   * The pane stack's top-to-bottom keys for a set of panel-study ids:
   * "main" plus one key per panel study. The stored order wins; a
   * legacy subPaneFirst layout seeds the equivalent order; missing keys
   * (a study added later) append at the bottom, and keys of removed
   * studies drop out.
   */
  function resolveStackKeys(panelIds: readonly string[]): string[] {
    let keys: string[]
    const stored = pane().stackOrder
    if (stored !== undefined) {
      keys = stored.filter((key) => key === "main" || panelIds.includes(key))
    } else if (pane().subPaneFirst === true && panelIds.length > 0) {
      const first = panelIds[0] as string
      keys = [first, "main", ...panelIds.slice(1)]
    } else {
      keys = ["main", ...panelIds]
    }
    if (!keys.includes("main")) {
      keys.unshift("main")
    }
    for (const id of panelIds) {
      if (!keys.includes(id)) {
        keys.push(id)
      }
    }
    return keys
  }

  const stackKeys = computed<readonly string[]>(() =>
    resolveStackKeys(panelInstances.value.map((inst) => instanceKey(inst.study))),
  )

  // The stack's membership as the layout itself states it, before any
  // run lands: the membership the stored heights answer to. It is read
  // from the layout's studies rather than the applied results because
  // results arrive after the layout loads, and a rebalance computed
  // from them would mistake "not run yet" for "removed" and hand a
  // stored height to the main chart that the study still owns.
  const layoutStackKeys = computed<readonly string[]>(() => {
    const panelIds = studiesOfPane(pane())
      .filter((study) => study.overlay !== true)
      .map((study) => instanceKey(study))
    const resolved = resolveStackKeys(panelIds)
    const admitted = new Set(buildSubPaneStack(resolved.filter((key) => key !== "main")).admitted)
    return resolved.filter((key) => key === "main" || admitted.has(key))
  })

  function stackIndexOf(key: string): number {
    return stackKeys.value.indexOf(key)
  }

  function stackOrderOf(key: string): number {
    return 10 + stackIndexOf(key)
  }

  const subStack = computed(() => buildSubPaneStack(stackKeys.value.filter((k) => k !== "main")))
  const admittedPanelIds = computed(() => new Set(subStack.value.admitted))

  const admittedPanelInstances = computed(() =>
    panelInstances.value
      .filter((inst) => admittedPanelIds.value.has(instanceKey(inst.study)))
      .sort((a, b) => stackOrderOf(instanceKey(a.study)) - stackOrderOf(instanceKey(b.study))),
  )

  // The stack members actually on screen, in stack order: the main
  // chart plus the admitted sub-panes. Heights, resize handles and the
  // phone budget all speak about exactly this set.
  const renderedStackKeys = computed<readonly string[]>(() =>
    stackKeys.value.filter((key) => key === "main" || admittedPanelIds.value.has(key)),
  )

  const heightDefaults = computed<StackHeightDefaults>(() => ({
    main: layout.panes.length <= 2 ? 340 : 280,
    sub: 150,
  }))

  const dragHeights = ref<Readonly<Record<string, number>> | undefined>(undefined)
  const dragUpper = ref<string | undefined>(undefined)

  // The heights the stack renders at: an in-flight drag's working copy
  // while one runs, otherwise the stored heights fitted to the device
  // -- on the phone the sub-panes hold their px and the main chart
  // flexes around them, on larger screens every pane is scaled
  // proportionally into the measured budget so the stack fills the
  // stage at any window size. Until a budget is measured (the first
  // frame) the stored heights are merely minimum-clamped.
  const heightsPx = computed<Readonly<Record<string, number>>>(() => {
    if (dragHeights.value !== undefined) {
      return dragHeights.value
    }
    const desired = fillStackHeights(
      pane().stackHeights,
      renderedStackKeys.value,
      heightDefaults.value,
    )
    if (isPhone.value && stackBudget.value > 0) {
      return fitStackHeightsToTotal(desired, renderedStackKeys.value, stackBudget.value)
    }
    if (stackBudget.value > 0) {
      return scaleStackHeightsToTotal(desired, renderedStackKeys.value, stackBudget.value)
    }
    return clampStackHeights(desired, renderedStackKeys.value)
  })

  function heightOf(key: string): number {
    return Math.round(heightsPx.value[key] ?? heightDefaults.value.sub)
  }

  // The main chart normally flexes into the leftover height; once a
  // budget is measured and a split exists to resize, it takes its
  // distributed share as a fixed height like every other stack member,
  // so a drag moves the boundary instead of the flex absorbing it.
  // With no sub-pane there is no split and the flex layout stands.
  const workbenchStyle = computed(() => {
    const style: { order: number; height?: string; flex?: string } = { order: mainStackOrder.value }
    if (stackBudget.value > 0 && resizePairs.value.length > 0) {
      const main = heightsPx.value["main"]
      if (main !== undefined) {
        style.height = `${Math.round(main)}px`
        style.flex = "0 0 auto"
      }
    }
    return style
  })

  const resizePairs = computed<readonly StackResizePair[]>(() => {
    const keys = renderedStackKeys.value
    const pairs: StackResizePair[] = []
    for (let index = 0; index + 1 < keys.length; index += 1) {
      const upper = keys[index] as string
      const lower = keys[index + 1] as string
      pairs.push({ upper, lower, order: stackOrderOf(upper) })
    }
    return pairs
  })

  function pairShare(pair: StackResizePair): number {
    const upper = heightsPx.value[pair.upper] ?? 0
    const lower = heightsPx.value[pair.lower] ?? 0
    const total = upper + lower
    return total > 0 ? Math.round((upper / total) * 100) : 50
  }

  function paneLabel(key: string): string {
    return key === "main" ? t("chart.pane.mainChart") : t("chart.pane.indicatorPane")
  }

  function commitHeights(px: Readonly<Record<string, number>>): void {
    const rounded: Record<string, number> = {}
    for (const [key, value] of Object.entries(px)) {
      rounded[key] = Math.round(value)
    }
    layout.updatePane(paneIndex, { stackHeights: rounded })
  }

  let dragState:
    | {
        readonly upper: string
        readonly lower: string
        readonly startY: number
        readonly start: Record<string, number>
        readonly pointerId: number
      }
    | undefined

  function onResizePointerDown(event: PointerEvent, pair: StackResizePair): void {
    if (dragState !== undefined) {
      return
    }
    const handle = event.currentTarget as HTMLElement
    handle.setPointerCapture(event.pointerId)
    dragState = {
      upper: pair.upper,
      lower: pair.lower,
      startY: event.clientY,
      start: { ...heightsPx.value },
      pointerId: event.pointerId,
    }
    dragHeights.value = dragState.start
    dragUpper.value = pair.upper
  }

  function onResizePointerMove(event: PointerEvent): void {
    const drag = dragState
    if (!drag || event.pointerId !== drag.pointerId) {
      return
    }
    dragHeights.value = transferStackHeight(
      drag.start,
      drag.upper,
      drag.lower,
      event.clientY - drag.startY,
    )
  }

  function onResizePointerUp(event: PointerEvent): void {
    const drag = dragState
    if (!drag || event.pointerId !== drag.pointerId) {
      return
    }
    const final = dragHeights.value
    dragState = undefined
    dragHeights.value = undefined
    dragUpper.value = undefined
    // The layout is written once per gesture, not per pointer move:
    // every write schedules a debounced server save, so a move stream
    // would turn one drag into dozens of layout writes.
    if (final !== undefined) {
      commitHeights(final)
    }
  }

  function onResizePointerCancel(event: PointerEvent): void {
    const drag = dragState
    if (!drag || event.pointerId !== drag.pointerId) {
      return
    }
    const final = dragHeights.value
    dragState = undefined
    dragHeights.value = undefined
    dragUpper.value = undefined
    // A cancel means the browser took the gesture over (scroll
    // takeover, context menu, interruption), not that the user undid
    // it: the boundary already moved on screen, so the heights reached
    // are kept rather than silently snapping back on the next render.
    if (
      final !== undefined &&
      Object.keys(final).some(
        (key) => Math.round(final[key] ?? 0) !== Math.round(drag.start[key] ?? 0),
      )
    ) {
      commitHeights(final)
    }
  }

  const RESIZE_KEY_STEP_PX = 8

  function onResizeKeydown(event: KeyboardEvent, pair: StackResizePair): void {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") {
      return
    }
    event.preventDefault()
    const delta = event.key === "ArrowDown" ? RESIZE_KEY_STEP_PX : -RESIZE_KEY_STEP_PX
    commitHeights(transferStackHeight(heightsPx.value, pair.upper, pair.lower, delta))
  }

  function onResizeDblClick(pair: StackResizePair): void {
    commitHeights(resetStackSplit(heightsPx.value, pair.upper, pair.lower, heightDefaults.value))
  }

  // Stored heights are rebalanced exactly here and in resize gestures,
  // never by rendering: when the layout's stack membership changes, a
  // departed pane's px go to the main chart and a new pane is funded
  // out of it (see rebalanceStackMembership), so survivors keep the
  // heights the user gave them.
  watch(layoutStackKeys, (keys) => {
    const stored = pane().stackHeights
    if (stored === undefined) {
      return
    }
    const settled =
      keys.every((key) => stored[key] !== undefined) && Object.keys(stored).length === keys.length
    if (settled) {
      return
    }
    layout.updatePane(paneIndex, {
      stackHeights: rebalanceStackMembership(stored, keys, heightDefaults.value),
    })
  })

  const hasSubPane = computed(() => panelInstances.value.length > 0)

  // Instances without an admitted sub-pane of their own (overlays, and
  // panel studies past the cap) are legend-only on the main chart: the
  // in-chart legend is their remove and settings affordance.
  const mainLegendInstances = computed(() =>
    instances.value.filter((inst) => !admittedPanelIds.value.has(instanceKey(inst.study))),
  )

  const mainStackOrder = computed(() => stackOrderOf("main"))
  const mainStackIndex = computed(() => stackIndexOf("main"))

  // Fixed rows around the stack: the header is the control strip
  // above the stack on every layout (it carries the symbol switcher,
  // so it must stay where a chart's controls are expected -- over the
  // chart, never under it), and the notice sits below the stack.
  const fixedOrder = computed(() => ({ header: 1, notice: 80 }))

  // The legend stops at the plot edge, and also clears the stack-move
  // arrows parked at the plot's top-right corner when they exist.
  const legendRight = computed(() => legendRightOffsetPx(priceAxisWidth.value, hasSubPane.value))

  function moveStackKey(key: string, direction: -1 | 1): void {
    const keys = [...stackKeys.value]
    const at = keys.indexOf(key)
    const swap = at + direction
    if (at < 0 || swap < 0 || swap >= keys.length) {
      return
    }
    const other = keys[swap] as string
    keys[swap] = key
    keys[at] = other
    layout.updatePane(paneIndex, { stackOrder: keys })
  }

  function onMainMoveUp(): void {
    moveStackKey("main", -1)
  }

  function onMainMoveDown(): void {
    moveStackKey("main", 1)
  }

  // On a phone the chart fills the pane's leftover height (fill-height),
  // so these fixed heights are only its pre-layout fallback there; on
  // larger screens the height is the main chart's fitted share of the
  // stack (see heightsPx), which the stage then fills exactly.
  const chartHeight = computed(() => {
    if (isPhone.value) {
      return hasSubPane.value ? 250 : 300
    }
    return heightOf("main")
  })
  return {
    sectionEl,
    chartHeight,
    stackKeys,
    subStack,
    stackIndexOf,
    moveStackKey,
    renderedStackKeys,
    admittedPanelInstances,
    mainLegendInstances,
    hasSubPane,
    mainStackOrder,
    mainStackIndex,
    fixedOrder,
    legendRight,
    workbenchStyle,
    resizePairs,
    dragUpper,
    heightOf,
    pairShare,
    paneLabel,
    stackOrderOf,
    onResizePointerDown,
    onResizePointerMove,
    onResizePointerUp,
    onResizePointerCancel,
    onResizeKeydown,
    onResizeDblClick,
    onMainMoveUp,
    onMainMoveDown,
  }
}
