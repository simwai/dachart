import { readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

import ts from 'typescript'
import { describe, expect, it } from 'vitest'

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..')

/**
 * File-naming gate (Simon's rule, 2027-01-01, completed 2027-01-02):
 * a file that defines an interface carries it in its name
 * (`<name>.interface.ts`), a file that defines a type carries
 * `<name>.type.ts`, one interface or type per file. The kind of a
 * declaration is visible from the file name alone.
 *
 * The gate scans every TypeScript source under apps/ and packages/
 * (plus the script blocks of .vue files) and fails when an exported
 * interface lives outside a `.interface.ts` file or an exported type
 * alias lives outside a `.type.ts` file.
 *
 * The one honest exception class is ALLOWLIST below: a type alias
 * whose definition is derived from a runtime value declared in the
 * same file — a zod schema read through `z.infer<typeof …>`, or a
 * const read through `typeof …`. Such a type is the read-side name
 * of that value; moving it into a `.type.ts` file would split the
 * schema from the type it defines and force a circular type-only
 * import pair, so it stays with its value. Every allowlist entry
 * names its reason, and the gate also fails on a stale entry (one
 * whose declaration no longer violates), so the list cannot rot.
 */

const ALLOWLIST: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  'apps/web/src/analytics.ts': {
    AnalyticsEventName:
      "Derived from the runtime value ANALYTICS_EVENT declared in this same file (typeof); the type is that value's read-side name and stays with it.",
  },
  'apps/web/src/api/community-client.ts': {
    AuthorPageView:
      "z.infer<typeof authorPageSchema>: the type is derived from the zod schema declared in this same file and stays with it as the schema's read-side name.",
  },
  'apps/web/src/i18n/index.ts': {
    AppLocale:
      "Derived from the runtime value SUPPORTED_LOCALES declared in this same file (typeof); the type is that value's read-side name and stays with it.",
  },
  'packages/shared/src/api-types.ts': {
    AuthRequest:
      "z.infer<typeof authRequestSchema>: the type is derived from the zod schema declared in this same file and stays with it as the schema's read-side name.",
    PasswordResetRequest:
      "z.infer<typeof passwordResetRequestSchema>: the type is derived from the zod schema declared in this same file and stays with it as the schema's read-side name.",
    PasswordResetConfirm:
      "z.infer<typeof passwordResetConfirmSchema>: the type is derived from the zod schema declared in this same file and stays with it as the schema's read-side name.",
    FeedbackCategory:
      "z.infer<typeof feedbackCategorySchema>: the type is derived from the zod schema declared in this same file and stays with it as the schema's read-side name.",
    SubmitFeedbackRequest:
      "z.infer<typeof submitFeedbackRequestSchema>: the type is derived from the zod schema declared in this same file and stays with it as the schema's read-side name.",
    ProblemBody:
      "z.infer<typeof problemBodySchema>: the type is derived from the zod schema declared in this same file and stays with it as the schema's read-side name.",
    FundingRatePoint:
      "z.infer<typeof fundingRatePointSchema>: the type is derived from the zod schema declared in this same file and stays with it as the schema's read-side name.",
    FundingHistoryQuery:
      "z.infer<typeof fundingHistoryQuerySchema>: the type is derived from the zod schema declared in this same file and stays with it as the schema's read-side name.",
    AddWatchlistItemRequest:
      "z.infer<typeof addWatchlistItemRequestSchema>: the type is derived from the zod schema declared in this same file and stays with it as the schema's read-side name.",
    SaveScriptRequest:
      "z.infer<typeof saveScriptRequestSchema>: the type is derived from the zod schema declared in this same file and stays with it as the schema's read-side name.",
    CreateAlertRequest:
      "z.infer<typeof createAlertRequestSchema>: the type is derived from the zod schema declared in this same file and stays with it as the schema's read-side name.",
    UpdateAlertRequest:
      "z.infer<typeof updateAlertRequestSchema>: the type is derived from the zod schema declared in this same file and stays with it as the schema's read-side name.",
    CreateScriptAlertRequest:
      "z.infer<typeof createScriptAlertRequestSchema>: the type is derived from the zod schema declared in this same file and stays with it as the schema's read-side name.",
  },
  'packages/shared/src/candle-schemas.ts': {
    CandleSource:
      "z.infer<typeof candleSourceSchema>: the type is derived from the zod schema declared in this same file and stays with it as the schema's read-side name.",
    SymbolRef:
      "z.infer<typeof symbolRefSchema>: the type is derived from the zod schema declared in this same file and stays with it as the schema's read-side name.",
  },
  'packages/shared/src/community.ts': {
    PublishPublicationRequest:
      "z.infer<typeof publishPublicationRequestSchema>: the type is derived from the zod schema declared in this same file and stays with it as the schema's read-side name.",
    EditPublicationRequest:
      "z.infer<typeof editPublicationRequestSchema>: the type is derived from the zod schema declared in this same file and stays with it as the schema's read-side name.",
    UpdatePublicationRequest:
      "z.infer<typeof updatePublicationRequestSchema>: the type is derived from the zod schema declared in this same file and stays with it as the schema's read-side name.",
    CreateCommentRequest:
      "z.infer<typeof createCommentRequestSchema>: the type is derived from the zod schema declared in this same file and stays with it as the schema's read-side name.",
    CreateReportRequest:
      "z.infer<typeof createReportRequestSchema>: the type is derived from the zod schema declared in this same file and stays with it as the schema's read-side name.",
    FollowSymbolRequest:
      "z.infer<typeof followSymbolRequestSchema>: the type is derived from the zod schema declared in this same file and stays with it as the schema's read-side name.",
  },
  'packages/shared/src/drawing.ts': {
    DrawingLineStyle:
      "z.infer<typeof drawingLineStyleSchema>: the type is derived from the zod schema declared in this same file and stays with it as the schema's read-side name.",
    DrawingKind:
      "z.infer<typeof drawingKindSchema>: the type is derived from the zod schema declared in this same file and stays with it as the schema's read-side name.",
    DrawingAnchor:
      "z.infer<typeof drawingAnchorSchema>: the type is derived from the zod schema declared in this same file and stays with it as the schema's read-side name.",
    Drawing:
      "z.infer<typeof drawingSchema>: the type is derived from the zod schema declared in this same file and stays with it as the schema's read-side name.",
    DrawingRenderItem:
      'Composed from DrawingLineStyle, which is allowlisted in this file; it stays with the schema-derived type it builds on.',
  },
  'packages/shared/src/layout.ts': {
    ChartType:
      "z.infer<typeof chartTypeSchema>: the type is derived from the zod schema declared in this same file and stays with it as the schema's read-side name.",
    PaneStudy:
      "z.infer<typeof paneStudySchema>: the type is derived from the zod schema declared in this same file and stays with it as the schema's read-side name.",
    PaneStudyInstance:
      "z.infer<typeof paneStudyInstanceSchema>: the type is derived from the zod schema declared in this same file and stays with it as the schema's read-side name.",
    PaneScale:
      "z.infer<typeof paneScaleSchema>: the type is derived from the zod schema declared in this same file and stays with it as the schema's read-side name.",
    PaneState:
      "z.infer<typeof paneStateSchema>: the type is derived from the zod schema declared in this same file and stays with it as the schema's read-side name.",
  },
  'packages/shared/src/paper.ts': {
    PaperInstanceStatus:
      "Derived from the runtime value PAPER_INSTANCE_STATUSES declared in this same file (typeof); the type is that value's read-side name and stays with it.",
    PaperPosition:
      "z.infer<typeof paperPositionSchema>: the type is derived from the zod schema declared in this same file and stays with it as the schema's read-side name.",
    PaperInstanceView:
      "z.infer<typeof paperInstanceViewSchema>: the type is derived from the zod schema declared in this same file and stays with it as the schema's read-side name.",
    PaperAggregates:
      "z.infer<typeof paperAggregatesSchema>: the type is derived from the zod schema declared in this same file and stays with it as the schema's read-side name.",
    PaperListResponse:
      "z.infer<typeof paperListResponseSchema>: the type is derived from the zod schema declared in this same file and stays with it as the schema's read-side name.",
    PaperTradeView:
      "z.infer<typeof paperTradeViewSchema>: the type is derived from the zod schema declared in this same file and stays with it as the schema's read-side name.",
    PaperFundingView:
      "z.infer<typeof paperFundingViewSchema>: the type is derived from the zod schema declared in this same file and stays with it as the schema's read-side name.",
    PaperEventView:
      "z.infer<typeof paperEventViewSchema>: the type is derived from the zod schema declared in this same file and stays with it as the schema's read-side name.",
    PaperDetailResponse:
      "z.infer<typeof paperDetailResponseSchema>: the type is derived from the zod schema declared in this same file and stays with it as the schema's read-side name.",
    CreatePaperInstanceRequest:
      "z.infer<typeof createPaperInstanceRequestSchema>: the type is derived from the zod schema declared in this same file and stays with it as the schema's read-side name.",
    UpdatePaperInstanceRequest:
      "z.infer<typeof updatePaperInstanceRequestSchema>: the type is derived from the zod schema declared in this same file and stays with it as the schema's read-side name.",
  },
  'packages/shared/src/rename-param-set-request.ts': {
    RenameParamSetRequest:
      "z.infer<typeof renameParamSetRequestSchema>: the type is derived from the zod schema declared in this same file and stays with it as the schema's read-side name.",
  },
  'packages/shared/src/results.ts': {
    RunKind:
      "z.infer<typeof runKindSchema>: the type is derived from the zod schema declared in this same file and stays with it as the schema's read-side name.",
    ResultTrade:
      "z.infer<typeof resultTradeSchema>: the type is derived from the zod schema declared in this same file and stays with it as the schema's read-side name.",
    GateVariantMetrics:
      "z.infer<typeof gateVariantMetricsSchema>: the type is derived from the zod schema declared in this same file and stays with it as the schema's read-side name.",
    GateVariants:
      "z.infer<typeof gateVariantsSchema>: the type is derived from the zod schema declared in this same file and stays with it as the schema's read-side name.",
    ResultMetrics:
      "z.infer<typeof resultMetricsSchema>: the type is derived from the zod schema declared in this same file and stays with it as the schema's read-side name.",
    EquityPoint:
      "z.infer<typeof equityPointSchema>: the type is derived from the zod schema declared in this same file and stays with it as the schema's read-side name.",
    EquityUnit:
      "z.infer<typeof equityUnitSchema>: the type is derived from the zod schema declared in this same file and stays with it as the schema's read-side name.",
    PushResultRequest:
      "z.infer<typeof pushResultRequestSchema>: the type is derived from the zod schema declared in this same file and stays with it as the schema's read-side name.",
    SeriesPoint:
      "z.infer<typeof seriesPointSchema>: the type is derived from the zod schema declared in this same file and stays with it as the schema's read-side name.",
    SeriesLine:
      "z.infer<typeof seriesLineSchema>: the type is derived from the zod schema declared in this same file and stays with it as the schema's read-side name.",
    SeriesBand:
      "z.infer<typeof seriesBandSchema>: the type is derived from the zod schema declared in this same file and stays with it as the schema's read-side name.",
    SeriesMarker:
      "z.infer<typeof seriesMarkerSchema>: the type is derived from the zod schema declared in this same file and stays with it as the schema's read-side name.",
    SeriesPlacement:
      "z.infer<typeof seriesPlacementSchema>: the type is derived from the zod schema declared in this same file and stays with it as the schema's read-side name.",
    PushSeriesRequest:
      "z.infer<typeof pushSeriesRequestSchema>: the type is derived from the zod schema declared in this same file and stays with it as the schema's read-side name.",
    OpenChartRequest:
      "z.infer<typeof openChartRequestSchema>: the type is derived from the zod schema declared in this same file and stays with it as the schema's read-side name.",
    CreateApiTokenRequest:
      "z.infer<typeof createApiTokenRequestSchema>: the type is derived from the zod schema declared in this same file and stays with it as the schema's read-side name.",
    SaveDataSourceCredentialRequest:
      "z.infer<typeof saveDataSourceCredentialRequestSchema>: the type is derived from the zod schema declared in this same file and stays with it as the schema's read-side name.",
    McpLayoutPaneSpec:
      "z.infer<typeof mcpLayoutPaneSpecSchema>: the type is derived from the zod schema declared in this same file and stays with it as the schema's read-side name.",
    CreateMcpLayoutRequest:
      "z.infer<typeof createMcpLayoutRequestSchema>: the type is derived from the zod schema declared in this same file and stays with it as the schema's read-side name.",
    InputOverrideValue:
      "z.infer<typeof inputOverrideValueSchema>: the type is derived from the zod schema declared in this same file and stays with it as the schema's read-side name.",
    AddIndicatorRequest:
      "z.infer<typeof addIndicatorRequestSchema>: the type is derived from the zod schema declared in this same file and stays with it as the schema's read-side name.",
    RemoveIndicatorRequest:
      "z.infer<typeof removeIndicatorRequestSchema>: the type is derived from the zod schema declared in this same file and stays with it as the schema's read-side name.",
    SetPaneSymbolRequest:
      "z.infer<typeof setPaneSymbolRequestSchema>: the type is derived from the zod schema declared in this same file and stays with it as the schema's read-side name.",
  },
  'packages/shared/src/roadmap.ts': {
    RoadmapFeatureStatus:
      "z.infer<typeof roadmapFeatureStatusSchema>: the type is derived from the zod schema declared in this same file and stays with it as the schema's read-side name.",
    CastRoadmapVoteRequest:
      "z.infer<typeof castRoadmapVoteRequestSchema>: the type is derived from the zod schema declared in this same file and stays with it as the schema's read-side name.",
  },
  'packages/shared/src/save-named-param-set-request.ts': {
    SaveNamedParamSetRequest:
      "z.infer<typeof saveNamedParamSetRequestSchema>: the type is derived from the zod schema declared in this same file and stays with it as the schema's read-side name.",
  },
  'packages/shared/src/save-param-run-request.ts': {
    SaveParamRunRequest:
      "z.infer<typeof saveParamRunRequestSchema>: the type is derived from the zod schema declared in this same file and stays with it as the schema's read-side name.",
  },
  'packages/shared/src/update-account-settings-request.ts': {
    UpdateAccountSettingsRequest:
      "z.infer<typeof updateAccountSettingsRequestSchema>: the type is derived from the zod schema declared in this same file and stays with it as the schema's read-side name.",
  },
  'packages/shared/src/share.ts': {
    PublishedStudyInput:
      "z.infer<typeof publishedStudyInputSchema>: the type is derived from the zod schema declared in this same file and stays with it as the schema's read-side name.",
    PublishedStudy:
      "z.infer<typeof publishedStudySchema>: the type is derived from the zod schema declared in this same file and stays with it as the schema's read-side name.",
    PublishedPane:
      "z.infer<typeof publishedPaneSchema>: the type is derived from the zod schema declared in this same file and stays with it as the schema's read-side name.",
    PublishShareSnapshotRequest:
      "z.infer<typeof publishShareSnapshotRequestSchema>: the type is derived from the zod schema declared in this same file and stays with it as the schema's read-side name.",
    ShareLinkListResponse:
      "z.infer<typeof shareLinkListResponseSchema>: the type is derived from the zod schema declared in this same file and stays with it as the schema's read-side name.",
    ScriptGrantLevel:
      "z.infer<typeof scriptGrantLevelSchema>: the type is derived from the zod schema declared in this same file and stays with it as the schema's read-side name.",
    ScriptAccessLevel:
      'Composed from ScriptGrantLevel, which is allowlisted in this file; it stays with the schema-derived type it builds on.',
    CreateScriptGrantRequest:
      "z.infer<typeof createScriptGrantRequestSchema>: the type is derived from the zod schema declared in this same file and stays with it as the schema's read-side name.",
  },
  'packages/shared/src/tester-properties.ts': {
    TesterPropertyKey:
      "Derived from the runtime value TESTER_PROPERTY_KEYS declared in this same file (typeof); the type is that value's read-side name and stays with it.",
    TesterProperties:
      "z.infer<typeof testerPropertiesSchema>: the type is derived from the zod schema declared in this same file and stays with it as the schema's read-side name.",
  },
  'packages/shared/src/tester-range.ts': {
    TesterRangePreset:
      "z.infer<typeof testerRangePresetSchema>: the type is derived from the zod schema declared in this same file and stays with it as the schema's read-side name.",
    TesterRangeSelection:
      "z.infer<typeof testerRangeSelectionSchema>: the type is derived from the zod schema declared in this same file and stays with it as the schema's read-side name.",
  },
  'packages/shared/src/wfo.ts': {
    WfoCadence:
      "z.infer<typeof wfoCadenceSchema>: the type is derived from the zod schema declared in this same file and stays with it as the schema's read-side name.",
    WfoScoreKind:
      "z.infer<typeof wfoScoreSchema>: the type is derived from the zod schema declared in this same file and stays with it as the schema's read-side name.",
    WfoValidation:
      "z.infer<typeof wfoValidationSchema>: the type is derived from the zod schema declared in this same file and stays with it as the schema's read-side name.",
    WfoSearch:
      "z.infer<typeof wfoSearchSchema>: the type is derived from the zod schema declared in this same file and stays with it as the schema's read-side name.",
    WfoPreset:
      "z.infer<typeof wfoPresetSchema>: the type is derived from the zod schema declared in this same file and stays with it as the schema's read-side name.",
    WfoDimension:
      "z.infer<typeof wfoDimensionSchema>: the type is derived from the zod schema declared in this same file and stays with it as the schema's read-side name.",
    WfoFixedInput:
      "z.infer<typeof wfoFixedInputSchema>: the type is derived from the zod schema declared in this same file and stays with it as the schema's read-side name.",
    WfoExclusion:
      "z.infer<typeof wfoExclusionSchema>: the type is derived from the zod schema declared in this same file and stays with it as the schema's read-side name.",
    WfoBooleanPrePass:
      "z.infer<typeof wfoBooleanPrePassSchema>: the type is derived from the zod schema declared in this same file and stays with it as the schema's read-side name.",
    WfoConfig:
      "z.infer<typeof wfoConfigSchema>: the type is derived from the zod schema declared in this same file and stays with it as the schema's read-side name.",
    WfoResultSummary:
      "z.infer<typeof wfoResultSummarySchema>: the type is derived from the zod schema declared in this same file and stays with it as the schema's read-side name.",
  },
}

function* walk(dir: string): Generator<string> {
  for (const entry of readdirSync(dir)) {
    if (
      entry === 'node_modules' ||
      entry === 'dist' ||
      entry === 'dist-server' ||
      entry.startsWith('.')
    )
      continue
    const path = join(dir, entry)
    if (statSync(path).isDirectory()) yield* walk(path)
    else yield path
  }
}

interface Declaration {
  readonly name: string
  readonly kind: 'interface' | 'type'
}

function declarationsIn(sourceText: string, fileName: string): Declaration[] {
  const sf = ts.createSourceFile(fileName, sourceText, ts.ScriptTarget.Latest, true)
  const found: Declaration[] = []
  for (const stmt of sf.statements) {
    const exported = stmt.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)
    if (!exported) continue
    if (ts.isInterfaceDeclaration(stmt)) found.push({ name: stmt.name.text, kind: 'interface' })
    else if (ts.isTypeAliasDeclaration(stmt)) found.push({ name: stmt.name.text, kind: 'type' })
  }
  return found
}

function declarationsOfFile(path: string): Declaration[] {
  const text = readFileSync(path, 'utf8')
  if (!path.endsWith('.vue')) return declarationsIn(text, path)
  // A .vue file's declarations live in its script blocks; the
  // template cannot declare types. Re-exports (`export type { X }
  // from …`) are ExportDeclarations, not declarations, and the AST
  // pass above already ignores them.
  const found: Declaration[] = []
  const pattern = /<script[^>]*>([\s\S]*?)<\/script>/g
  for (const match of text.matchAll(pattern)) {
    found.push(...declarationsIn(match[1] ?? '', path))
  }
  return found
}

describe('file naming: interfaces and types live in named files', () => {
  it('every exported interface is in a .interface.ts file and every exported type alias in a .type.ts file, apart from the allowlisted schema-derived types', () => {
    const problems: string[] = []
    const seenAllowlist = new Set<string>()
    const roots = [join(repoRoot, 'apps'), join(repoRoot, 'packages')]
    for (const rootDir of roots) {
      for (const path of walk(rootDir)) {
        const isTs = path.endsWith('.ts') && !path.endsWith('.d.ts')
        const isVue = path.endsWith('.vue')
        if (!isTs && !isVue) continue
        const rel = relative(repoRoot, path)
        for (const decl of declarationsOfFile(path)) {
          const inNamedFile =
            decl.kind === 'interface' ? rel.endsWith('.interface.ts') : rel.endsWith('.type.ts')
          if (inNamedFile) continue
          const reason = ALLOWLIST[rel]?.[decl.name]
          if (reason !== undefined) {
            seenAllowlist.add(`${rel}::${decl.name}`)
            continue
          }
          problems.push(
            `${rel}: exported ${decl.kind} ${decl.name} must live in a ${decl.kind === 'interface' ? '.interface.ts' : '.type.ts'} file`,
          )
        }
      }
    }
    for (const [file, entries] of Object.entries(ALLOWLIST)) {
      for (const name of Object.keys(entries)) {
        if (!seenAllowlist.has(`${file}::${name}`)) {
          problems.push(
            `${file}: allowlist entry ${name} is stale (the declaration no longer violates); remove it`,
          )
        }
      }
    }
    expect(problems).toEqual([])
  })
})
