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
const PANEL = readFileSync(join(process.cwd(), 'apps/web/src/components/wfo-panel.vue'), 'utf8')
const SESSIONS = readFileSync(join(process.cwd(), 'apps/web/src/pine/wfo-job-sessions.ts'), 'utf8')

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

// The setup view's landing tab (Simon's decision, 2027-01-01):
// the panel used to open on the stored-runs list whenever this
// device held any, so starting a new run always cost an extra
// click on "Neu" first. Entering the panel means starting work,
// so the initial tab is "new" unconditionally — the stored list
// stays one click away and in-session switching is untouched.
// The tab state now lives in the per-instance session (the
// session factory is the initialiser the assertion pins).
describe('WFO setup lands on the new-run form (2027-01-01)', () => {
  it('initialises the setup tab to "new" even when stored runs exist', () => {
    expect(SESSIONS).toContain("setupTab: ref<'runs' | 'new'>('new')")
  })

  it('no longer picks the entry tab from what this device has stored', () => {
    expect(PANEL).not.toContain('_stored.value.length === 0 && _jobs.value.length === 0')
  })

  it('keeps both in-session tab switches wired', () => {
    expect(PANEL).toContain(`@click="_setupTab = 'runs'"`)
    expect(PANEL).toContain(`@click="_setupTab = 'new'"`)
  })
})

// Kazewawa (r/microsaas, 2027-01-01) tapped "Quick optimisation"
// several times and reported it broken: the chip only flipped two
// selects and renamed the Start button below the fold, so on a
// phone the tap was invisible. The contract now: the chips carry a
// caption, and a tap leaves a receipt under the chips naming what
// was applied, with its own Start button at the tap's location.
describe('WFO preset tap leaves visible feedback (kazewawa fix, 2027-01-01)', () => {
  it('captions the preset chips as a preset group', () => {
    expect(PANEL).toContain("t('tester.wfo.presetCaption')")
  })

  it('records the applied preset and counts the tap', () => {
    expect(PANEL).toContain('_presetNotice.value = preset')
    expect(PANEL).toContain('ANALYTICS_EVENT.wfoPresetApplied')
  })

  it('renders the receipt under the chips with its own start button', () => {
    expect(PANEL).toContain('data-testid="wfo-preset-notice"')
    expect(PANEL).toContain("t('tester.wfo.presetApplied'")
    expect(PANEL).toContain('data-testid="wfo-preset-start"')
  })

  it('clears the receipt when an axis is changed by hand', () => {
    expect(PANEL).toContain('@change="_presetNotice = undefined"')
  })
})

// Simon (2027-01-02): started two optimisation jobs on two
// strategies, both ran, but the job overview showed only one.
// The store held both records the whole time — the panel's list
// was the snapshot it had loaded at mount, refreshed only when
// the bound session settled, so the second job's start (a store
// write like any other) never reached the list of the panel
// already showing. The contract now: the panel subscribes to
// the store's job-change announcements, re-reads on a strategy
// switch, and unsubscribes on unmount.
describe('job overview follows the store, not the mount snapshot (2027-01-02)', () => {
  it('subscribes to job-change announcements on mount', () => {
    expect(PANEL).toContain('_unsubscribeJobs = onWfoJobsChanged(scheduleJobsReload)')
  })

  it('re-reads the job list on a debounced schedule and on an instance switch', () => {
    expect(PANEL).toContain('void reloadJobs()')
  })

  it('unsubscribes and clears the pending reload on unmount', () => {
    expect(PANEL).toContain('_unsubscribeJobs?.()')
    expect(PANEL).toContain('window.clearTimeout(_jobsReloadTimer)')
  })
})
