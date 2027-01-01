import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// The WFO-open freeze (diagnosed 2027-01-01): opening walk-forward
// swapped the tester body for the WFO panel with v-if, so every
// toggle tore the tester tree down and rebuilt it — a ~2,000
// mutation burst that blocked the main thread for ~1 s on a
// desktop and ~6 s under 6x CPU throttling, which read as a
// frozen page. The contract that prevents it is a source
// property: both sides stay mounted and the toggle only flips
// visibility, the WFO side mounting lazily at its first open so
// a tester that never opens it pays nothing. The guest save
// prompt's part of the same diagnosis — the card lying over the
// phone tab bar and swallowing its taps — is pinned here too:
// on a phone the card floats above the bar's reserve.
const TESTER = readFileSync(
  join(process.cwd(), 'apps/web/src/components/strategy-tester.vue'),
  'utf8',
)
const SAVE_PROMPT = readFileSync(
  join(process.cwd(), 'apps/web/src/components/save-prompt.vue'),
  'utf8',
)

describe('WFO open keeps both panel sides mounted (2027-01-01)', () => {
  it('mounts the WFO panel lazily and only toggles its visibility afterwards', () => {
    const panelTag = /<WfoPanel[^>]*>/.exec(TESTER)?.[0] ?? ''
    expect(panelTag).toContain('v-if="_wfoMounted && props.scriptSource !== undefined"')
    expect(panelTag).toContain('v-show="_wfoOpen"')
    expect(TESTER).toContain('_wfoMounted.value = true')
  })

  it('keeps the tester body mounted while walk-forward is open', () => {
    expect(TESTER).toContain('v-show="!_wfoOpen"')
    expect(TESTER).not.toContain('v-if="!_wfoOpen"')
  })

  it('no longer destroys and rebuilds the equity chart on the toggle', () => {
    const watchBody = /watch\(_wfoOpen, \(open\) => \{[^}]*\}\)/.exec(TESTER)?.[0] ?? ''
    expect(watchBody).not.toContain('destroyEquityChart')
    expect(watchBody).not.toContain('syncEquityChart')
  })
})

describe('guest save prompt stays off the phone tab bar (2027-01-01)', () => {
  it('floats above the tab bar reserve on a phone', () => {
    expect(SAVE_PROMPT).toContain('max-[768px]:bottom-[calc(var(--phone-tab-bar-reserve)+0.5rem)]')
  })
})
