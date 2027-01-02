import { from } from 'super-result'

import { z } from 'zod'

import { i18n } from '../i18n'

import { type PanelSection } from './panel-section.interface.js'

import { type PanelSelection } from './panel-selection.interface.js'

/**
 * The one section every strategy tester on the layout shares.
 * TradingView's tester is a single panel view whose strategy is
 * picked inside it; a tab per strategy made the phone panel grow a
 * wide button for every strategy on the layout.
 */
export const TESTER_SECTION_KEY = 'tester'

// The English caption as a stable constant for callers that only need
// the fallback text; the sections built below translate at call time.
export const TESTER_SECTION_LABEL = 'Strategy Tester'

/**
 * The tables tab caption: the fixed view name, numbered only when
 * several scripts produced tables and the tabs must stay apart.
 */
export function tablesSectionLabel(index: number, total: number): string {
  return total > 1
    ? i18n.global.t('results.sections.tablesNumbered', { index: index + 1 })
    : i18n.global.t('results.sections.tables')
}

/**
 * The panel's sections, in tab order: the shared tester section
 * first (only when the layout carries at least one strategy), then
 * one section per script whose run produced tables.
 */
export function buildPanelSections(
  hasTesters: boolean,
  tables: ReadonlyArray<{ readonly key: string; readonly name: string }>,
): PanelSection[] {
  const sections: PanelSection[] = []
  if (hasTesters) {
    sections.push({
      key: TESTER_SECTION_KEY,
      kind: 'tester',
      label: i18n.global.t('results.sections.tester'),
    })
  }
  for (const [index, entry] of tables.entries()) {
    sections.push({
      key: entry.key,
      kind: 'tables',
      label: tablesSectionLabel(index, tables.length),
    })
  }
  return sections
}

/**
 * A stored selection answers to what is on screen now: a key whose
 * entry left the layout resolves to the first remaining key instead
 * of pointing at something gone, so removal never needs its own
 * cleanup path.
 */
export function resolveSelectedKey(
  keys: readonly string[],
  selectedKey: string | undefined,
): string | undefined {
  return selectedKey !== undefined && keys.includes(selectedKey) ? selectedKey : keys[0]
}

export const EMPTY_PANEL_SELECTION: PanelSelection = {
  sectionKey: undefined,
  strategyKey: undefined,
}

const panelSelectionSchema = z.object({
  sectionKey: z.string().min(1).optional(),
  strategyKey: z.string().min(1).optional(),
})

export function panelSelectionStorageKey(layoutId: string): string {
  return `dachart.bottomPanel.${layoutId}`
}

export function parsePanelSelection(raw: string | null): PanelSelection {
  if (raw === null) {
    return EMPTY_PANEL_SELECTION
  }
  const parsed = from((): unknown => JSON.parse(raw))
  if (!parsed.ok) {
    return EMPTY_PANEL_SELECTION
  }
  const result = panelSelectionSchema.safeParse(parsed.value)
  return result.success
    ? { sectionKey: result.data.sectionKey, strategyKey: result.data.strategyKey }
    : EMPTY_PANEL_SELECTION
}

export function serializePanelSelection(selection: PanelSelection): string {
  return JSON.stringify(selection)
}
