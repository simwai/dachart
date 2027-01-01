// Layout management for the MCP surface: create layouts, and edit the
// panes and applied studies of existing ones. Every write is assembled
// as a full layout state and saved through LayoutService -- the same
// persistence path the UI uses -- so a layout built here opens in the
// UI exactly as if the user had built it there, and the state is
// re-validated against the layout contract before every save.
//
// A pane carries any number of study instances (see
// paneStudyInstanceSchema): "add indicator" appends a new instance
// with a fresh id, and a study is removed by that instance id. The
// panel cap matches the UI's: at most MAX_INDICATOR_PANES non-overlay
// studies per pane.
import { inject, injectable } from 'tsyringe'
import { randomUUID } from 'node:crypto'

import { err, ok, type Result } from 'super-result'

import {
  layoutStateSchema,
  LEGACY_STUDY_ID,
  MAX_INDICATOR_PANES,
  panelStudyCount,
  studiesOfPane,
  studiesWithoutInstance,
  type PaneState,
  type PaneStudyInstance,
} from '@dachart/shared/layout.js'
import { type LayoutState } from '@dachart/shared/layout-state.interface.js'
import type {
  AddIndicatorRequest,
  CreateMcpLayoutRequest,
  InputOverrideValue,
  RemoveIndicatorRequest,
  SetPaneSymbolRequest,
} from '@dachart/shared/results.js'
import { type McpLayoutDetailView } from '@dachart/shared/mcp-layout-detail-view.interface.js'
import { type McpLayoutSummaryView } from '@dachart/shared/mcp-layout-summary-view.interface.js'
import { type McpPaneView } from '@dachart/shared/mcp-pane-view.interface.js'
import { type McpStudyView } from '@dachart/shared/mcp-study-view.interface.js'
import { HttpProblem } from '../http/http-problem.js'
import { LayoutService } from '../workspace/layout-service.js'
import { type LayoutRecord } from '../workspace/layout-record.interface.js'
import { type Page } from '../workspace/page.interface.js'
import { type PageRequest } from '../workspace/page-request.interface.js'
import { ScriptService } from '../workspace/script-service.js'
import { type ScriptRecord } from '../workspace/script-record.interface.js'
import { analyzeScript } from './analyze-script.js'
import { type ScriptAnalysis } from './script-analysis.interface.js'

@injectable()
export class LayoutManagementService {
  private readonly _layouts: LayoutService
  private readonly _scripts: ScriptService

  constructor(
    @inject(LayoutService) layouts: LayoutService,
    @inject(ScriptService) scripts: ScriptService,
  ) {
    this._layouts = layouts
    this._scripts = scripts
  }

  async listLayouts(userId: number, page: PageRequest): Promise<Page<McpLayoutSummaryView>> {
    const result = await this._layouts.list(userId, page)
    return {
      items: result.items.map((record) => ({
        id: String(record.id),
        name: record.name,
        paneCount: record.state.panes.length,
        createdAt: record.createdAt,
        updatedAt: record.updatedAt,
      })),
      nextCursor: result.nextCursor,
    }
  }

  async getLayout(
    userId: number,
    layoutId: number,
  ): Promise<Result<McpLayoutDetailView, HttpProblem>> {
    const layout = await this._layouts.get(userId, layoutId)
    if (!layout.ok) {
      return layout
    }
    return ok(this._toDetail(layout.value))
  }

  async createLayout(
    userId: number,
    request: CreateMcpLayoutRequest,
  ): Promise<Result<McpLayoutDetailView, HttpProblem>> {
    const state: LayoutState = {
      panes: request.panes.map((pane) => ({
        symbolId: pane.symbolId,
        source: pane.source,
        timeframe: pane.timeframe,
        chartType: pane.chartType,
      })),
    }
    const invalid = validateState(state)
    if (invalid) {
      return err(invalid)
    }
    const created = await this._layouts.create(userId, request.name, state)
    if (!created.ok) {
      return created
    }
    return ok(this._toDetail(created.value))
  }

  async addIndicator(
    userId: number,
    request: AddIndicatorRequest,
  ): Promise<Result<McpLayoutDetailView, HttpProblem>> {
    const layout = await this._loadLayout(userId, request.layoutId)
    if (!layout.ok) {
      return layout
    }
    const record = layout.value
    const paneResult = paneAt(record, request.paneIndex)
    if (!paneResult.ok) {
      return paneResult
    }
    const pane = paneResult.value
    const script = await this._resolveScript(userId, request)
    if (!script.ok) {
      return script
    }
    const overrides = request.inputs ?? {}
    const analysis = analyzeScript(script.value.source)
    const unusable = unusableScript(script.value, analysis)
    if (unusable) {
      return err(unusable)
    }
    const invalidOverride = validateOverrides(script.value, analysis, overrides)
    if (invalidOverride) {
      return err(invalidOverride)
    }
    // The stored inputs are the overrides that differ from the script's
    // defaults -- the same set a UI run writes into the layout.
    const effective: Record<string, InputOverrideValue> = {}
    for (const input of analysis.inputs) {
      const value = overrides[input.id]
      if (value !== undefined && value !== input.defaultValue) {
        effective[input.id] = value
      }
    }
    const existing = studiesOfPane(pane).map((entry) => this._withPlacement(entry))
    const overlay = analysis.overlay === true
    if (!overlay && panelStudyCount(existing) >= MAX_INDICATOR_PANES) {
      return err(
        new HttpProblem(
          400,
          'Indicator Pane Cap',
          `Maximum of ${MAX_INDICATOR_PANES} indicator panes reached`,
        ),
      )
    }
    const study: PaneStudyInstance = {
      id: randomUUID(),
      name: script.value.name,
      source: script.value.source,
      scriptId: String(script.value.id),
      inputs: effective,
      overlay,
    }
    return this._savePane(userId, record, request.paneIndex, {
      ...pane,
      study: undefined,
      studies: [...existing, study],
    })
  }

  async removeIndicator(
    userId: number,
    request: RemoveIndicatorRequest,
  ): Promise<Result<McpLayoutDetailView, HttpProblem>> {
    const layout = await this._loadLayout(userId, request.layoutId)
    if (!layout.ok) {
      return layout
    }
    const record = layout.value
    // Deprecated alias from the one-study-per-pane contract: a purely
    // numeric studyId is a pane index and clears that pane's studies,
    // which is what removing "the" study meant when a pane held one.
    if (/^[0-9]+$/.test(request.studyId)) {
      const paneIndex = Number(request.studyId)
      const pane = record.state.panes[paneIndex]
      if (!pane || studiesOfPane(pane).length === 0) {
        return err(
          new HttpProblem(404, 'Study Not Found', `Pane ${paneIndex} holds no applied study.`),
        )
      }
      return this._savePane(userId, record, paneIndex, {
        ...pane,
        study: undefined,
        studies: [],
        subPaneFirst: undefined,
        stackOrder: undefined,
      })
    }
    for (const [paneIndex, pane] of record.state.panes.entries()) {
      const studies = studiesOfPane(pane)
      if (!studies.some((entry) => (entry.id ?? LEGACY_STUDY_ID) === request.studyId)) {
        continue
      }
      return this._savePane(userId, record, paneIndex, {
        ...pane,
        study: undefined,
        studies: studiesWithoutInstance(studies, request.studyId),
        stackOrder: pane.stackOrder?.filter((key) => key !== request.studyId),
      })
    }
    return err(
      new HttpProblem(
        404,
        'Study Not Found',
        `No study instance "${request.studyId}" exists in this layout.`,
      ),
    )
  }

  async setPaneSymbol(
    userId: number,
    request: SetPaneSymbolRequest,
  ): Promise<Result<McpLayoutDetailView, HttpProblem>> {
    const layout = await this._loadLayout(userId, request.layoutId)
    if (!layout.ok) {
      return layout
    }
    const record = layout.value
    const paneResult = paneAt(record, request.paneIndex)
    if (!paneResult.ok) {
      return paneResult
    }
    return this._savePane(userId, record, request.paneIndex, {
      ...paneResult.value,
      symbolId: request.symbolId,
      source: request.source,
      timeframe: request.timeframe,
    })
  }

  private async _loadLayout(
    userId: number,
    rawLayoutId: string,
  ): Promise<Result<LayoutRecord, HttpProblem>> {
    const layoutId = readLayoutId(rawLayoutId)
    if (layoutId === undefined) {
      return err(invalidLayoutId())
    }
    return this._layouts.get(userId, layoutId)
  }

  private async _resolveScript(
    userId: number,
    request: AddIndicatorRequest,
  ): Promise<Result<ScriptRecord, HttpProblem>> {
    if (request.scriptId !== undefined) {
      const scriptId = Number(request.scriptId)
      if (!Number.isInteger(scriptId) || scriptId < 1) {
        return err(
          new HttpProblem(400, 'Invalid Script Id', 'scriptId must be the id of a library script.'),
        )
      }
      return this._scripts.getById(userId, scriptId)
    }
    return this._scripts.findByName(userId, request.scriptName ?? '')
  }

  /** Replace one pane, re-validate the whole state, and save it whole. */
  private async _savePane(
    userId: number,
    record: LayoutRecord,
    paneIndex: number,
    pane: PaneState,
  ): Promise<Result<McpLayoutDetailView, HttpProblem>> {
    const panes = record.state.panes.map((current, index) => (index === paneIndex ? pane : current))
    const state: LayoutState = { panes }
    const invalid = validateState(state)
    if (invalid) {
      return err(invalid)
    }
    const saved = await this._layouts.update(userId, record.id, record.name, state)
    if (!saved.ok) {
      return saved
    }
    return ok(this._toDetail(saved.value))
  }

  private _toDetail(record: LayoutRecord): McpLayoutDetailView {
    return {
      id: String(record.id),
      name: record.name,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
      panes: record.state.panes.map((pane, index) => this._toPaneView(pane, index)),
    }
  }

  /**
   * Fill in a stored instance's placement from its source when the
   * instance predates placement tracking, so cap counting reads the
   * same placement the UI would render.
   */
  private _withPlacement(study: PaneStudyInstance): PaneStudyInstance {
    if (study.overlay !== undefined) {
      return study
    }
    const analysis = analyzeScript(study.source)
    return analysis.overlay === undefined ? study : { ...study, overlay: analysis.overlay }
  }

  private _toPaneView(pane: PaneState, index: number): McpPaneView {
    return {
      index,
      symbolId: pane.symbolId,
      source: pane.source,
      timeframe: pane.timeframe,
      chartType: pane.chartType,
      studies: studiesOfPane(pane).map((study) => this._toStudyView(study)),
    }
  }

  private _toStudyView(study: PaneStudyInstance): McpStudyView {
    const analysis = analyzeScript(study.source, study.inputs ?? {})
    const firstError = analysis.errors[0]
    return {
      id: study.id ?? LEGACY_STUDY_ID,
      name: study.name,
      scriptId: study.scriptId ?? null,
      placement: analysis.overlay === undefined ? null : analysis.overlay ? 'overlay' : 'panel',
      inputs: study.inputs ?? {},
      declaredInputs: analysis.inputs,
      ...(firstError ? { analysisError: firstError.message } : {}),
    }
  }
}

function readLayoutId(raw: string): number | undefined {
  const id = Number(raw)
  return Number.isInteger(id) && id >= 1 ? id : undefined
}

function invalidLayoutId(): HttpProblem {
  return new HttpProblem(400, 'Invalid Layout Id', 'layoutId must be the id of a layout.')
}

function paneAt(record: LayoutRecord, paneIndex: number): Result<PaneState, HttpProblem> {
  const pane = record.state.panes[paneIndex]
  if (!pane) {
    return err(
      new HttpProblem(
        400,
        'Invalid Pane',
        `The layout has ${record.state.panes.length} pane(s); paneIndex ${paneIndex} does not exist.`,
      ),
    )
  }
  return ok(pane)
}

function validateState(state: LayoutState): HttpProblem | undefined {
  const parsed = layoutStateSchema.safeParse(state)
  if (parsed.success) {
    return undefined
  }
  const issue = parsed.error.issues[0]
  return new HttpProblem(
    400,
    'Invalid Layout State',
    issue ? issue.message : 'The layout state does not match the layout contract.',
  )
}

function unusableScript(script: ScriptRecord, analysis: ScriptAnalysis): HttpProblem | undefined {
  const firstError = analysis.errors[0]
  if (firstError) {
    return new HttpProblem(
      400,
      'Script Does Not Compile',
      `Script "${script.name}" does not compile: ${firstError.message}${
        firstError.line !== undefined ? ` (line ${firstError.line})` : ''
      }`,
    )
  }
  if (analysis.kind === undefined) {
    return new HttpProblem(
      400,
      'Not A Study',
      `Script "${script.name}" declares no indicator, study or strategy header.`,
    )
  }
  if (analysis.kind === 'library') {
    return new HttpProblem(
      400,
      'Not A Study',
      `Script "${script.name}" is a library; libraries cannot be applied to a pane.`,
    )
  }
  return undefined
}

function validateOverrides(
  script: ScriptRecord,
  analysis: ScriptAnalysis,
  overrides: Readonly<Record<string, InputOverrideValue>>,
): HttpProblem | undefined {
  const declared = new Map(analysis.inputs.map((input) => [input.id, input]))
  for (const [id, value] of Object.entries(overrides)) {
    const input = declared.get(id)
    if (!input) {
      const known = analysis.inputs.map((entry) => `${entry.id} (${entry.title})`).join(', ')
      return new HttpProblem(
        400,
        'Unknown Input',
        `Script "${script.name}" declares no input "${id}". Declared inputs: ${known || 'none'}.`,
      )
    }
    const typeProblem = checkInputType(input.type, input.defaultValue, value)
    if (typeProblem) {
      return new HttpProblem(
        400,
        'Invalid Input Value',
        `Input "${id}" (${input.title}) of "${script.name}": ${typeProblem}`,
      )
    }
    if (input.options !== undefined && !input.options.some((option) => option === value)) {
      return new HttpProblem(
        400,
        'Invalid Input Value',
        `Input "${id}" (${input.title}) of "${script.name}" must be one of: ${input.options
          .map((option) => JSON.stringify(option))
          .join(', ')}.`,
      )
    }
    if (typeof value === 'number') {
      if (input.minval !== undefined && value < input.minval) {
        return new HttpProblem(
          400,
          'Invalid Input Value',
          `Input "${id}" (${input.title}) of "${script.name}" must be at least ${input.minval}.`,
        )
      }
      if (input.maxval !== undefined && value > input.maxval) {
        return new HttpProblem(
          400,
          'Invalid Input Value',
          `Input "${id}" (${input.title}) of "${script.name}" must be at most ${input.maxval}.`,
        )
      }
    }
  }
  return undefined
}

const STRING_VALUED_TYPES = new Set([
  'string',
  'source',
  'timeframe',
  'symbol',
  'resolution',
  'color',
  'time',
])

function checkInputType(
  engineType: string,
  defaultValue: InputOverrideValue,
  value: InputOverrideValue,
): string | undefined {
  switch (engineType) {
    case 'integer':
      return typeof value === 'number' && Number.isInteger(value)
        ? undefined
        : 'expected an integer value.'
    case 'float':
      return typeof value === 'number' ? undefined : 'expected a numeric value.'
    case 'bool':
      return typeof value === 'boolean' ? undefined : 'expected a boolean value.'
    default:
      if (STRING_VALUED_TYPES.has(engineType)) {
        return typeof value === 'string' ? undefined : 'expected a string value.'
      }
      return typeof value === typeof defaultValue
        ? undefined
        : `expected a ${typeof defaultValue} value.`
  }
}
