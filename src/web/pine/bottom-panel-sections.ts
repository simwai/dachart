import { from } from "super-result"
import { z } from "zod"

/**
 * The one section every strategy tester on the layout shares.
 * TradingView's tester is a single panel view whose strategy is
 * picked inside it; a tab per strategy made the phone panel grow a
 * wide button for every strategy on the layout.
 */
export const TESTER_SECTION_KEY = "tester"
export const TESTER_SECTION_LABEL = "Strategy Tester"

export interface PanelSection {
  readonly key: string
  readonly kind: "tester" | "tables"
  /** Tab caption: the fixed tester label, or the table script's name. */
  readonly label: string
}

/**
 * The panel's sections, in tab order: the shared tester section
 * first (only when the layout carries at least one strategy), then
 * one section per script whose run produced tables.
 */
export function buildPanelSections(
  hasTesters: boolean,
  tables: readonly { readonly key: string; readonly name: string }[],
): PanelSection[] {
  const sections: PanelSection[] = []
  if (hasTesters) {
    sections.push({ key: TESTER_SECTION_KEY, kind: "tester", label: TESTER_SECTION_LABEL })
  }
  for (const entry of tables) {
    sections.push({ key: entry.key, kind: "tables", label: entry.name })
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

/** What the panel remembers per layout: the open section and the
 * strategy picked inside the tester section. */
export interface PanelSelection {
  readonly sectionKey: string | undefined
  readonly strategyKey: string | undefined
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
