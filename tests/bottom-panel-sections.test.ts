import { describe, expect, it } from 'vitest'

import {
  buildPanelSections,
  EMPTY_PANEL_SELECTION,
  panelSelectionStorageKey,
  parsePanelSelection,
  resolveSelectedKey,
  serializePanelSelection,
  TESTER_SECTION_KEY,
  TESTER_SECTION_LABEL,
} from '../apps/web/src/pine/bottom-panel-sections.js'

const TABLES = [
  { key: 'tables:0:alpha', name: 'Alpha Dashboard' },
  { key: 'tables:1:beta', name: 'Beta Grid' },
]

describe('buildPanelSections', () => {
  it('collapses every strategy into one tester section, ahead of the tables sections', () => {
    const sections = buildPanelSections(true, TABLES)
    expect(sections).toEqual([
      { key: TESTER_SECTION_KEY, kind: 'tester', label: TESTER_SECTION_LABEL },
      { key: 'tables:0:alpha', kind: 'tables', label: 'Tables 1' },
      { key: 'tables:1:beta', kind: 'tables', label: 'Tables 2' },
    ])
  })

  it("captions a lone tables tab with the view name, never the script's name", () => {
    const sections = buildPanelSections(true, [{ key: 'tables:0:alpha', name: 'Alpha Dashboard' }])
    expect(sections[1]).toEqual({ key: 'tables:0:alpha', kind: 'tables', label: 'Tables' })
  })

  it('omits the tester section when the layout carries no strategy', () => {
    const sections = buildPanelSections(false, TABLES)
    expect(sections.map((section) => section.kind)).toEqual(['tables', 'tables'])
  })

  it('leaves tables sections untouched when there are no testers to collapse', () => {
    const sections = buildPanelSections(false, TABLES)
    expect(sections.map((section) => section.key)).toEqual(TABLES.map((entry) => entry.key))
  })

  it('is empty when nothing produced a section', () => {
    expect(buildPanelSections(false, [])).toEqual([])
  })
})

describe('resolveSelectedKey', () => {
  const testers = ['0:strat-a', '0:strat-b', '1:strat-c']

  it('keeps the picked strategy, so the dropdown choice is the rendered tester', () => {
    expect(resolveSelectedKey(testers, '1:strat-c')).toBe('1:strat-c')
  })

  it('falls back to the first remaining strategy when the picked one is removed', () => {
    expect(resolveSelectedKey(['0:strat-a', '0:strat-b'], '1:strat-c')).toBe('0:strat-a')
  })

  it('defaults to the first strategy when nothing was ever picked', () => {
    expect(resolveSelectedKey(testers, undefined)).toBe('0:strat-a')
  })

  it('keeps a single strategy selected without any pick', () => {
    expect(resolveSelectedKey(['0:only'], undefined)).toBe('0:only')
    expect(resolveSelectedKey(['0:only'], '0:only')).toBe('0:only')
  })

  it('resolves to nothing when no keys remain', () => {
    expect(resolveSelectedKey([], '0:gone')).toBeUndefined()
    expect(resolveSelectedKey([], undefined)).toBeUndefined()
  })

  it('applies the same fallback to sections: a removed tables section yields the first section', () => {
    const sections = buildPanelSections(true, []).map((section) => section.key)
    expect(resolveSelectedKey(sections, 'tables:0:gone')).toBe(TESTER_SECTION_KEY)
  })
})

describe('panel selection persistence', () => {
  it('keys the stored selection by layout', () => {
    expect(panelSelectionStorageKey('layout-7')).toBe('dachart.bottomPanel.layout-7')
    expect(panelSelectionStorageKey('layout-8')).not.toBe(panelSelectionStorageKey('layout-7'))
  })

  it('round-trips a selection through serialize and parse', () => {
    const selection = { sectionKey: 'tables:0:alpha', strategyKey: '1:strat-c' }
    expect(parsePanelSelection(serializePanelSelection(selection))).toEqual(selection)
  })

  it('parses a section-only selection with the strategy left open', () => {
    expect(parsePanelSelection(JSON.stringify({ sectionKey: TESTER_SECTION_KEY }))).toEqual({
      sectionKey: TESTER_SECTION_KEY,
      strategyKey: undefined,
    })
  })

  it('treats missing, corrupt, or wrong-shaped storage as no memory', () => {
    expect(parsePanelSelection(null)).toEqual(EMPTY_PANEL_SELECTION)
    expect(parsePanelSelection('{not json')).toEqual(EMPTY_PANEL_SELECTION)
    expect(parsePanelSelection(JSON.stringify({ sectionKey: 42 }))).toEqual(EMPTY_PANEL_SELECTION)
    expect(parsePanelSelection(JSON.stringify(['tester']))).toEqual(EMPTY_PANEL_SELECTION)
  })
})
