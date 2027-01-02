// Layout management is the MCP surface's one structural write path, so
// these tests pin its contract: writes land in the same layout state
// the UI saves (asserted by reading the layout back through
// LayoutService and the shared layout schema), input overrides are
// validated against the script's own declarations, and two users never
// see each other's layouts or scripts.

import { beforeAll, describe, expect, it } from 'vitest'

import { parseLayoutState } from '../packages/shared/src/layout.js'
import { createDatabase, epochSecondsNow, migrateDatabase } from '../apps/server/src/db/client.js'
import { type Database } from '../apps/server/src/db/database.type.js'
import { UserEntity } from '../apps/server/src/db/user-entity.js'
import { LayoutManagementService } from '../apps/server/src/mcp/layout-management-service.js'
import { LayoutService } from '../apps/server/src/workspace/layout-service.js'
import { type PageRequest } from '../apps/server/src/workspace/page-request.interface.js'
import { ScriptService } from '../apps/server/src/workspace/script-service.js'

const FIRST_PAGE: PageRequest = { cursor: undefined, limit: 50 }

const PANEL_STUDY = `//@version=5
indicator("ZZ Panel Study", overlay=false)
len = input.int(14, "Length", minval=2, maxval=50)
mult = input.float(2.0, "Multiplier", minval=0.5, maxval=5.0, step=0.1)
mode = input.string("Fast", "Mode", options=["Fast", "Slow"])
show = input.bool(true, "Show line")
plot(show ? ta.rsi(close, len) * mult : na, "RSI x")
`

const OVERLAY_STUDY = `//@version=5
indicator("ZZ Overlay Study", overlay=true)
len = input.int(9, "EMA length", minval=2, maxval=100)
plot(ta.ema(close, len), "EMA")
`

const BROKEN_SCRIPT = `//@version=5
indicator("ZZ Broken", overlay=true)
plot(ta.ema(close, )
`

const LIBRARY_SCRIPT = `//@version=5
library("ZZ Lib", overlay=true)
export f() => close
plot(f())
`

let db: Database
let layouts: LayoutService
let scripts: ScriptService
let management: LayoutManagementService
let userA = 0
let userB = 0
let panelStudyId = 0
let overlayStudyId = 0

beforeAll(async () => {
  db = createDatabase(':memory:')
  await migrateDatabase(db)
  layouts = new LayoutService(db)
  scripts = new ScriptService(db)
  management = new LayoutManagementService(layouts, scripts)
  const now = epochSecondsNow()
  const users = db.getRepository(UserEntity)
  const inserted = await users.save([
    users.create({ email: 'a@example.com', passwordHash: 'x', createdAt: now, updatedAt: now }),
    users.create({ email: 'b@example.com', passwordHash: 'x', createdAt: now, updatedAt: now }),
  ])
  userA = inserted[0]?.id ?? 0
  userB = inserted[1]?.id ?? 0
  const panel = await scripts.create(userA, 'ZZ Panel Study', PANEL_STUDY)
  const overlay = await scripts.create(userA, 'ZZ Overlay Study', OVERLAY_STUDY)
  if (!panel.ok || !overlay.ok) {
    throw new Error('fixture scripts were not saved')
  }
  panelStudyId = panel.value.id
  overlayStudyId = overlay.value.id
})

async function createLayout(userId: number, name: string): Promise<string> {
  const created = await management.createLayout(userId, {
    name,
    panes: [{ symbolId: 'BTCUSDT', source: 'bybit', timeframe: '4h', chartType: 'candles' }],
  })
  if (!created.ok) {
    throw new Error(`layout fixture failed: ${created.error.detail}`)
  }
  return created.value.id
}

describe('createLayout', () => {
  it('builds the state the UI would save and returns the detail view', async () => {
    const created = await management.createLayout(userA, {
      name: 'MCP built',
      panes: [
        { symbolId: 'BTCUSDT', source: 'bybit', timeframe: '4h', chartType: 'candles' },
        { symbolId: 'AAPL', source: 'yahoo', timeframe: '1d', chartType: 'heikin-ashi' },
      ],
    })
    expect(created.ok).toBe(true)
    if (!created.ok) {
      return
    }
    expect(created.value.panes).toHaveLength(2)
    expect(created.value.panes[1]).toMatchObject({
      index: 1,
      symbolId: 'AAPL',
      source: 'yahoo',
      timeframe: '1d',
      chartType: 'heikin-ashi',
      studies: [],
    })
    const stored = await layouts.get(userA, Number(created.value.id))
    expect(stored.ok).toBe(true)
    if (stored.ok) {
      expect(parseLayoutState(JSON.parse(JSON.stringify(stored.value.state)))).toEqual(
        stored.value.state,
      )
    }
  })

  it('rejects a pane combination the layout contract forbids', async () => {
    const created = await management.createLayout(userA, {
      name: 'Bad combo',
      panes: [{ symbolId: 'AAPL', source: 'yahoo', timeframe: '7m', chartType: 'candles' }],
    })
    expect(created.ok).toBe(false)
    if (!created.ok) {
      expect(created.error.status).toBe(400)
      expect(created.error.title).toBe('Invalid Layout State')
    }
  })

  it('rejects a duplicate layout name', async () => {
    const created = await management.createLayout(userA, {
      name: 'MCP built',
      panes: [{ symbolId: 'BTCUSDT', source: 'bybit', timeframe: '1h', chartType: 'candles' }],
    })
    expect(created.ok).toBe(false)
    if (!created.ok) {
      expect(created.error.status).toBe(409)
    }
  })
})

describe('listLayouts and getLayout', () => {
  it('lists summaries for the owner only', async () => {
    const pageA = await management.listLayouts(userA, FIRST_PAGE)
    expect(pageA.items.length).toBeGreaterThan(0)
    expect(pageA.items[0]).toMatchObject({
      name: expect.any(String),
      paneCount: expect.any(Number),
    })
    const pageB = await management.listLayouts(userB, FIRST_PAGE)
    expect(pageB.items).toHaveLength(0)
  })

  it("hides another user's layout behind a 404", async () => {
    const id = await createLayout(userA, 'Private A')
    const foreign = await management.getLayout(userB, Number(id))
    expect(foreign.ok).toBe(false)
    if (!foreign.ok) {
      expect(foreign.error.status).toBe(404)
    }
  })
})

describe('addIndicator', () => {
  it('applies a library script by name with a validated override', async () => {
    const layoutId = await createLayout(userA, 'With panel study')
    const applied = await management.addIndicator(userA, {
      layoutId,
      paneIndex: 0,
      scriptName: 'ZZ Panel Study',
      inputs: { input_0: 21 },
    })
    expect(applied.ok).toBe(true)
    if (!applied.ok) {
      return
    }
    const study = applied.value.panes[0]?.studies[0]
    expect(study).toMatchObject({
      id: expect.any(String),
      name: 'ZZ Panel Study',
      scriptId: String(panelStudyId),
      placement: 'panel',
      inputs: { input_0: 21 },
    })
    expect(study?.id).not.toBe('0')
    expect(study?.declaredInputs.map((input) => input.id)).toEqual([
      'input_0',
      'input_1',
      'input_2',
      'input_3',
    ])
    expect(study?.declaredInputs[0]).toMatchObject({ defaultValue: 14, currentValue: 21 })
    // The stored state is exactly the instance shape the UI writes.
    const stored = await layouts.get(userA, Number(layoutId))
    expect(stored.ok).toBe(true)
    if (stored.ok) {
      expect(stored.value.state.panes[0]?.study).toBeUndefined()
      expect(stored.value.state.panes[0]?.studies).toEqual([
        {
          id: expect.any(String),
          name: 'ZZ Panel Study',
          source: PANEL_STUDY,
          scriptId: String(panelStudyId),
          inputs: { input_0: 21 },
          overlay: false,
        },
      ])
    }
  })

  it('applies by id, reports overlay placement and drops default-equal overrides', async () => {
    const layoutId = await createLayout(userA, 'With overlay study')
    const applied = await management.addIndicator(userA, {
      layoutId,
      paneIndex: 0,
      scriptId: String(overlayStudyId),
      inputs: { input_0: 9 },
    })
    expect(applied.ok).toBe(true)
    if (!applied.ok) {
      return
    }
    expect(applied.value.panes[0]?.studies[0]).toMatchObject({
      placement: 'overlay',
      inputs: {},
    })
  })

  it('appends a second study instead of replacing the first', async () => {
    const layoutId = await createLayout(userA, 'Two studies')
    const first = await management.addIndicator(userA, {
      layoutId,
      paneIndex: 0,
      scriptName: 'ZZ Panel Study',
    })
    expect(first.ok).toBe(true)
    const second = await management.addIndicator(userA, {
      layoutId,
      paneIndex: 0,
      scriptName: 'ZZ Overlay Study',
    })
    expect(second.ok).toBe(true)
    if (second.ok) {
      const studies = second.value.panes[0]?.studies ?? []
      expect(studies.map((study) => study.name)).toEqual(['ZZ Panel Study', 'ZZ Overlay Study'])
      expect(studies[0]?.id).not.toBe(studies[1]?.id)
    }
  })

  it('holds two instances of one script with different inputs', async () => {
    const layoutId = await createLayout(userA, 'Same script twice')
    await management.addIndicator(userA, {
      layoutId,
      paneIndex: 0,
      scriptName: 'ZZ Panel Study',
      inputs: { input_0: 10 },
    })
    const second = await management.addIndicator(userA, {
      layoutId,
      paneIndex: 0,
      scriptName: 'ZZ Panel Study',
      inputs: { input_0: 30 },
    })
    expect(second.ok).toBe(true)
    if (second.ok) {
      const studies = second.value.panes[0]?.studies ?? []
      expect(studies).toHaveLength(2)
      expect(studies[0]?.inputs).toEqual({ input_0: 10 })
      expect(studies[1]?.inputs).toEqual({ input_0: 30 })
      expect(studies[0]?.id).not.toBe(studies[1]?.id)
    }
  })

  it('refuses the seventh panel study but not a seventh overlay', async () => {
    const layoutId = await createLayout(userA, 'Cap')
    for (let index = 0; index < 6; index += 1) {
      const applied = await management.addIndicator(userA, {
        layoutId,
        paneIndex: 0,
        scriptName: 'ZZ Panel Study',
      })
      expect(applied.ok).toBe(true)
    }
    const seventh = await management.addIndicator(userA, {
      layoutId,
      paneIndex: 0,
      scriptName: 'ZZ Panel Study',
    })
    expect(seventh.ok).toBe(false)
    if (!seventh.ok) {
      expect(seventh.error.status).toBe(400)
      expect(seventh.error.detail).toContain('Maximum of 6 indicator panes reached')
    }
    const overlay = await management.addIndicator(userA, {
      layoutId,
      paneIndex: 0,
      scriptName: 'ZZ Overlay Study',
    })
    expect(overlay.ok).toBe(true)
    if (overlay.ok) {
      expect(overlay.value.panes[0]?.studies).toHaveLength(7)
    }
  })

  it('rejects an unknown input key and names the declared inputs', async () => {
    const layoutId = await createLayout(userA, 'Unknown input')
    const applied = await management.addIndicator(userA, {
      layoutId,
      paneIndex: 0,
      scriptName: 'ZZ Panel Study',
      inputs: { nope: 1 },
    })
    expect(applied.ok).toBe(false)
    if (!applied.ok) {
      expect(applied.error.title).toBe('Unknown Input')
      expect(applied.error.detail).toContain('input_0')
    }
  })

  it('rejects type, range and option violations', async () => {
    const layoutId = await createLayout(userA, 'Invalid overrides')
    const cases: ReadonlyArray<Record<string, number | string | boolean>> = [
      { input_0: 2.5 },
      { input_0: 51 },
      { input_1: 'fast' },
      { input_2: 'Medium' },
      { input_3: 1 },
    ]
    for (const inputs of cases) {
      const applied = await management.addIndicator(userA, {
        layoutId,
        paneIndex: 0,
        scriptName: 'ZZ Panel Study',
        inputs,
      })
      expect(applied.ok).toBe(false)
      if (!applied.ok) {
        expect(applied.error.title).toBe('Invalid Input Value')
      }
    }
  })

  it('rejects scripts that do not compile and libraries', async () => {
    await scripts.create(userA, 'ZZ Broken', BROKEN_SCRIPT)
    await scripts.create(userA, 'ZZ Lib', LIBRARY_SCRIPT)
    const layoutId = await createLayout(userA, 'Unusable scripts')
    const broken = await management.addIndicator(userA, {
      layoutId,
      paneIndex: 0,
      scriptName: 'ZZ Broken',
    })
    expect(broken.ok).toBe(false)
    if (!broken.ok) {
      expect(broken.error.title).toBe('Script Does Not Compile')
    }
    const library = await management.addIndicator(userA, {
      layoutId,
      paneIndex: 0,
      scriptName: 'ZZ Lib',
    })
    expect(library.ok).toBe(false)
    if (!library.ok) {
      expect(library.error.title).toBe('Not A Study')
    }
  })

  it("rejects a bad pane index and another user's script", async () => {
    const layoutId = await createLayout(userA, 'Guards')
    const badPane = await management.addIndicator(userA, {
      layoutId,
      paneIndex: 3,
      scriptName: 'ZZ Panel Study',
    })
    expect(badPane.ok).toBe(false)
    if (!badPane.ok) {
      expect(badPane.error.title).toBe('Invalid Pane')
    }
    const foreign = await management.addIndicator(userB, {
      layoutId,
      paneIndex: 0,
      scriptName: 'ZZ Panel Study',
    })
    expect(foreign.ok).toBe(false)
    if (!foreign.ok) {
      expect(foreign.error.status).toBe(404)
    }
  })
})

describe('removeIndicator', () => {
  it('removes exactly the named instance and leaves the others', async () => {
    const layoutId = await createLayout(userA, 'Remove one')
    await management.addIndicator(userA, {
      layoutId,
      paneIndex: 0,
      scriptName: 'ZZ Panel Study',
      inputs: { input_0: 10 },
    })
    const both = await management.addIndicator(userA, {
      layoutId,
      paneIndex: 0,
      scriptName: 'ZZ Panel Study',
      inputs: { input_0: 30 },
    })
    expect(both.ok).toBe(true)
    if (!both.ok) {
      return
    }
    const firstId = both.value.panes[0]?.studies[0]?.id ?? ''
    const removed = await management.removeIndicator(userA, { layoutId, studyId: firstId })
    expect(removed.ok).toBe(true)
    if (removed.ok) {
      const studies = removed.value.panes[0]?.studies ?? []
      expect(studies).toHaveLength(1)
      expect(studies[0]?.inputs).toEqual({ input_0: 30 })
    }
    const again = await management.removeIndicator(userA, { layoutId, studyId: firstId })
    expect(again.ok).toBe(false)
    if (!again.ok) {
      expect(again.error.status).toBe(404)
    }
  })

  it("keeps the numeric pane-index alias: it clears the pane's studies", async () => {
    const layoutId = await createLayout(userA, 'Removable')
    const applied = await management.addIndicator(userA, {
      layoutId,
      paneIndex: 0,
      scriptName: 'ZZ Panel Study',
    })
    expect(applied.ok).toBe(true)
    const removed = await management.removeIndicator(userA, { layoutId, studyId: '0' })
    expect(removed.ok).toBe(true)
    if (removed.ok) {
      expect(removed.value.panes[0]?.studies).toEqual([])
    }
    const stored = await layouts.get(userA, Number(layoutId))
    expect(stored.ok).toBe(true)
    if (stored.ok) {
      expect(stored.value.state.panes[0]?.study).toBeUndefined()
      expect(stored.value.state.panes[0]?.studies).toEqual([])
      expect(stored.value.state.panes[0]?.subPaneFirst).toBeUndefined()
    }
    const again = await management.removeIndicator(userA, { layoutId, studyId: '0' })
    expect(again.ok).toBe(false)
    if (!again.ok) {
      expect(again.error.status).toBe(404)
    }
  })

  it('404s on an unknown instance id', async () => {
    const layoutId = await createLayout(userA, 'Bad study id')
    const removed = await management.removeIndicator(userA, { layoutId, studyId: 'study-0' })
    expect(removed.ok).toBe(false)
    if (!removed.ok) {
      expect(removed.error.status).toBe(404)
      expect(removed.error.title).toBe('Study Not Found')
    }
  })

  it('reads a legacy singular-study layout and removes its study by the legacy id', async () => {
    const created = await layouts.create(userA, 'Legacy shape', {
      panes: [
        {
          symbolId: 'BTCUSDT',
          source: 'bybit',
          timeframe: '4h',
          chartType: 'candles',
          study: {
            name: 'ZZ Panel Study',
            source: PANEL_STUDY,
            scriptId: String(panelStudyId),
            inputs: { input_0: 21 },
          },
        },
      ],
    })
    expect(created.ok).toBe(true)
    if (!created.ok) {
      return
    }
    const layoutId = String(created.value.id)
    const detail = await management.getLayout(userA, created.value.id)
    expect(detail.ok).toBe(true)
    if (detail.ok) {
      expect(detail.value.panes[0]?.studies).toHaveLength(1)
      expect(detail.value.panes[0]?.studies[0]).toMatchObject({
        id: 'legacy',
        name: 'ZZ Panel Study',
        inputs: { input_0: 21 },
      })
    }
    const removed = await management.removeIndicator(userA, { layoutId, studyId: 'legacy' })
    expect(removed.ok).toBe(true)
    if (removed.ok) {
      expect(removed.value.panes[0]?.studies).toEqual([])
    }
  })
})

describe('setPaneSymbol', () => {
  it('moves a pane to a new symbol and timeframe', async () => {
    const layoutId = await createLayout(userA, 'Retarget')
    const moved = await management.setPaneSymbol(userA, {
      layoutId,
      paneIndex: 0,
      symbolId: 'ETHUSDT',
      source: 'bybit',
      timeframe: '1h',
    })
    expect(moved.ok).toBe(true)
    if (moved.ok) {
      expect(moved.value.panes[0]).toMatchObject({
        symbolId: 'ETHUSDT',
        source: 'bybit',
        timeframe: '1h',
      })
    }
  })

  it('keeps an applied study when the pane symbol changes', async () => {
    const layoutId = await createLayout(userA, 'Retarget keeps study')
    await management.addIndicator(userA, {
      layoutId,
      paneIndex: 0,
      scriptName: 'ZZ Overlay Study',
    })
    const moved = await management.setPaneSymbol(userA, {
      layoutId,
      paneIndex: 0,
      symbolId: 'SOLUSDT',
      source: 'bybit',
      timeframe: '15m',
    })
    expect(moved.ok).toBe(true)
    if (moved.ok) {
      expect(moved.value.panes[0]?.studies[0]?.name).toBe('ZZ Overlay Study')
    }
  })

  it('rejects a stock pane on a timeframe outside the ladder', async () => {
    const layoutId = await createLayout(userA, 'Bad retarget')
    const moved = await management.setPaneSymbol(userA, {
      layoutId,
      paneIndex: 0,
      symbolId: 'AAPL',
      source: 'yahoo',
      timeframe: '7m',
    })
    expect(moved.ok).toBe(false)
    if (!moved.ok) {
      expect(moved.error.title).toBe('Invalid Layout State')
    }
  })
})
