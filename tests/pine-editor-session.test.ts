import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { EMA_CROSS_EXAMPLE } from '../apps/web/src/pine/sample-scripts.js'
import { parseEditorSession, serializeEditorSession } from '../apps/web/src/pine/editor-session.js'
import { type PineEditorSession } from '../apps/web/src/pine/pine-editor-session.interface.js'
import {
  editorLoadForStudy,
  startingEditorSession,
  usePineStore,
} from '../apps/web/src/stores/pine-store.js'

class MemoryStorage {
  private readonly _values = new Map<string, string>()

  getItem(key: string): string | null {
    return this._values.get(key) ?? null
  }

  setItem(key: string, value: string): void {
    this._values.set(key, value)
  }
}

const SESSION: PineEditorSession = {
  activeId: 'script-1',
  name: 'EMA Cross Strategy',
  source: '//@version=5\nstrategy("EMA Cross Strategy")\n',
  savedName: 'EMA Cross Strategy',
  savedSource: '//@version=5\nstrategy("EMA Cross Strategy")\n',
  cursor: { line: 2, col: 12 },
}

describe('Pine editor session', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', new MemoryStorage())
    setActivePinia(createPinia())
  })

  it('round-trips the selected script, buffer and cursor', () => {
    expect(parseEditorSession(serializeEditorSession(SESSION))).toEqual(SESSION)
  })

  it('rejects corrupt or incomplete stored sessions', () => {
    expect(parseEditorSession('{oops')).toBeUndefined()
    expect(parseEditorSession('{"name":"Missing source and cursor"}')).toBeUndefined()
  })

  it('restores the stored session when a new store is created', () => {
    localStorage.setItem('dachart.pine.editorSession.v1', serializeEditorSession(SESSION))

    const pine = usePineStore()

    expect(pine.activeId).toBe(SESSION.activeId)
    expect(pine.name).toBe(SESSION.name)
    expect(pine.source).toBe(SESSION.source)
    expect(pine.editorCursor).toEqual(SESSION.cursor)
  })

  it('persists an edited draft and cursor across store recreation', () => {
    const first = usePineStore()
    first.newDraft('//@version=5\nindicator("Draft")\n', 'Draft')
    first.setEditorCursor(2, 10)

    setActivePinia(createPinia())
    const restored = usePineStore()

    expect(restored.activeId).toBeUndefined()
    expect(restored.name).toBe('Draft')
    expect(restored.source).toBe('//@version=5\nindicator("Draft")\n')
    expect(restored.editorCursor).toEqual({ line: 2, col: 10 })
  })
})

describe('starting editor sample', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', new MemoryStorage())
    setActivePinia(createPinia())
  })

  it('preloads the compact EMA cross example for a fresh visitor', () => {
    const pine = usePineStore()

    expect(pine.activeId).toBeUndefined()
    expect(pine.name).toBe(EMA_CROSS_EXAMPLE.name)
    expect(pine.source).toBe(EMA_CROSS_EXAMPLE.source)
    expect(pine.source.split('\n')).toHaveLength(14)
    expect(pine.source).toContain('// Example script: press Run')
    expect(pine.source).toContain('strategy.entry("Long", strategy.long)')
    expect(pine.source).toContain('strategy.entry("Short", strategy.short)')
  })

  it('turns a stored default empty draft into the starting example', () => {
    const empty: PineEditorSession = {
      name: 'Untitled script',
      source: '',
      cursor: { line: 1, col: 1 },
    }

    expect(startingEditorSession(empty)).toEqual({
      name: EMA_CROSS_EXAMPLE.name,
      source: EMA_CROSS_EXAMPLE.source,
      cursor: { line: 1, col: 1 },
    })
  })

  it('never replaces a restored buffer or a saved script session', () => {
    expect(startingEditorSession(SESSION)).toBe(SESSION)

    const ownEmptyDraft: PineEditorSession = {
      name: 'My named draft',
      source: '',
      cursor: { line: 1, col: 1 },
    }
    expect(startingEditorSession(ownEmptyDraft)).toBe(ownEmptyDraft)

    const savedEmptyScript: PineEditorSession = {
      activeId: 'script-1',
      name: 'Saved script',
      source: '',
      savedName: 'Saved script',
      savedSource: '',
      cursor: { line: 1, col: 1 },
    }
    expect(startingEditorSession(savedEmptyScript)).toBe(savedEmptyScript)
  })

  it('keeps edits to the starting example across store recreation', () => {
    const first = usePineStore()
    const edited = `${EMA_CROSS_EXAMPLE.source}// My change\n`
    first.setSource(edited)

    setActivePinia(createPinia())
    const restored = usePineStore()
    expect(restored.name).toBe(EMA_CROSS_EXAMPLE.name)
    expect(restored.source).toBe(edited)
  })

  it('lets a script opened from the Indicators modal replace the sample and persist', () => {
    const first = usePineStore()
    expect(first.source).toBe(EMA_CROSS_EXAMPLE.source)

    // The modal's read-more action loads its entry through newDraft.
    const modalSource = '//@version=5\nindicator("Modal script")\n'
    first.newDraft(modalSource, 'Modal script')
    expect(first.source).toBe(modalSource)

    setActivePinia(createPinia())
    const restored = usePineStore()
    expect(restored.name).toBe('Modal script')
    expect(restored.source).toBe(modalSource)
  })
})

describe('editorLoadForStudy', () => {
  const scripts = [
    {
      id: 'script-1',
      name: 'Saved study',
      source: '//@version=5\nindicator("Saved study")\n',
      createdAt: '2026-12-25T00:00:00.000Z',
      updatedAt: '2026-12-25T00:00:00.000Z',
    },
  ]

  it('selects the saved script when the instance still matches it exactly', () => {
    expect(
      editorLoadForStudy(
        { name: scripts[0].name, source: scripts[0].source, scriptId: scripts[0].id },
        scripts,
      ),
    ).toEqual({ kind: 'script', id: 'script-1' })
  })

  it('loads the instance as a draft when its exact source differs from the saved script', () => {
    const source = '//@version=5\nindicator("Changed instance")\n'
    expect(
      editorLoadForStudy({ name: 'Changed instance', source, scriptId: 'script-1' }, scripts),
    ).toEqual({ kind: 'draft', name: 'Changed instance', source })
  })

  it('loads a sample instance as a draft copy', () => {
    const source = '//@version=5\nstrategy("EMA Cross Strategy")\n'
    expect(editorLoadForStudy({ name: 'EMA Cross Strategy', source }, scripts)).toEqual({
      kind: 'draft',
      name: 'EMA Cross Strategy',
      source,
    })
  })

  // A layout study whose scriptId names a script that no longer
  // exists (e.g. a free-pack port removed after the layout was
  // saved — the ChrisMoody ports, removed 2026-12-30) degrades to a
  // draft load of its stored source; the layout itself is never
  // rejected over the dangling id, because the stored source is the
  // ground truth the run path uses.
  it('loads an instance whose script was removed as a draft of its stored source', () => {
    const source = '//@version=5\nindicator("MacD Custom Indicator")\n'
    expect(
      editorLoadForStudy(
        {
          name: 'MacD Custom Indicator — Multiple Time Frame [ChrisMoody]',
          source,
          scriptId: 'pack-macd-custom-mtf',
        },
        scripts,
      ),
    ).toEqual({
      kind: 'draft',
      name: 'MacD Custom Indicator — Multiple Time Frame [ChrisMoody]',
      source,
    })
  })
})

describe('openStudyInEditor', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', new MemoryStorage())
    setActivePinia(createPinia())
  })

  it("loads the chart instance's exact source and persists it", () => {
    const source = '//@version=5\nstrategy("EMA Cross Strategy")\n'
    const first = usePineStore()
    first.openStudyInEditor({ name: 'EMA Cross Strategy', source })

    expect(first.activeId).toBeUndefined()
    expect(first.name).toBe('EMA Cross Strategy')
    expect(first.source).toBe(source)
    expect(first.editorCursor).toEqual({ line: 1, col: 1 })

    setActivePinia(createPinia())
    const restored = usePineStore()
    expect(restored.name).toBe('EMA Cross Strategy')
    expect(restored.source).toBe(source)
  })
})
