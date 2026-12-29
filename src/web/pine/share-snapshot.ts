import { LEGACY_STUDY_ID, studiesOfPane, type PaneState } from "../../shared/layout.js"
import type { TesterProperties } from "../../shared/tester-properties.js"
import type { TesterRangeSelection } from "../../shared/tester-range.js"
import type { WfoConfig, WfoResultSummary } from "../../shared/wfo.js"
import type {
  PublishedPane,
  PublishedStudy,
  PublishShareSnapshotRequest,
} from "../../shared/share.js"
import type { AppliedStudy } from "../stores/pine-store"
import { parseDeclaredScale, type DeclaredScale } from "./series-scale.js"

/**
 * What one pane's studies have produced, keyed by study instance id:
 * the pine store's applied runs while the owner is looking at the
 * chart. A study without a run publishes as a name with empty outputs.
 */
export type AppliedLookup = (paneIndex: number, instanceId: string) => AppliedStudy | undefined

function publishStudy(
  name: string,
  instanceId: string,
  source: string,
  showOrderLabels: boolean | undefined,
  testerRange: TesterRangeSelection | undefined,
  testerProperties: TesterProperties | undefined,
  wfoConfig: WfoConfig | undefined,
  wfoResultSummary: WfoResultSummary | undefined,
  applied: AppliedStudy | undefined,
): PublishedStudy {
  const declaredScale: DeclaredScale | undefined = parseDeclaredScale(source)
  const base = {
    instanceId,
    name,
    ...(declaredScale !== undefined ? { declaredScale } : {}),
    ...(showOrderLabels !== undefined ? { showOrderLabels } : {}),
    ...(testerRange !== undefined ? { testerRange } : {}),
    ...(testerProperties !== undefined ? { testerProperties: { ...testerProperties } } : {}),
    ...(wfoConfig !== undefined ? { wfoConfig } : {}),
    ...(wfoResultSummary !== undefined ? { wfoResultSummary } : {}),
  }
  if (applied === undefined) {
    return {
      ...base,
      inputs: [],
      series: [],
      fills: [],
      drawings: [],
      tables: [],
      trades: [],
      candles: [],
    }
  }
  const { result } = applied
  return {
    ...base,
    ...(result.meta !== undefined ? { meta: result.meta } : {}),
    ...(result.properties.length > 0
      ? { properties: result.properties.map((view) => ({ ...view })) }
      : {}),
    inputs: result.inputs.map((input) => ({
      id: input.id,
      title: input.title,
      type: input.type,
      currentValue: input.currentValue,
    })),
    series: result.series.map((view) => ({
      ...view,
      data: view.data.map((point) => (point === null ? null : { ...point })),
    })),
    fills: result.fills.map((fill) => ({
      plotId1: fill.plotId1,
      plotId2: fill.plotId2,
      color: fill.color,
      title: fill.title,
      ...(fill.colors !== undefined ? { colors: [...fill.colors] } : {}),
    })),
    drawings: [...result.drawings],
    tables: result.tables.map((table) => ({
      ...table,
      cells: table.cells.map((cell) => ({ ...cell })),
    })),
    trades: [...result.trades],
    ...(result.openPosition !== undefined ? { openPosition: result.openPosition } : {}),
    candles: [...applied.candles],
  }
}

/**
 * Build the publishable snapshot for a layout from its panes and the
 * runs the owner's client has already computed. The study source is
 * read only to learn the declared scale (a rendering fact the shared
 * view cannot recompute without the source); it is never copied into
 * the snapshot, whose shape has no field that could hold it.
 */
export function buildShareSnapshot(
  panes: readonly PaneState[],
  applied: AppliedLookup,
): PublishShareSnapshotRequest {
  const published: PublishedPane[] = panes.map((pane, paneIndex) => ({
    symbolId: pane.symbolId,
    source: pane.source,
    timeframe: pane.timeframe,
    chartType: pane.chartType,
    ...(pane.scale !== undefined ? { scale: pane.scale } : {}),
    ...(pane.stackOrder !== undefined ? { stackOrder: [...pane.stackOrder] } : {}),
    ...(pane.subPaneFirst !== undefined ? { subPaneFirst: pane.subPaneFirst } : {}),
    studies: studiesOfPane(pane).map((study) => {
      const instanceId = study.id ?? LEGACY_STUDY_ID
      return publishStudy(
        study.name,
        instanceId,
        study.source,
        study.showOrderLabels,
        study.testerRange,
        study.testerProperties,
        study.wfoConfig,
        study.wfoResultSummary,
        applied(paneIndex, instanceId),
      )
    }),
  }))
  return { panes: published }
}
