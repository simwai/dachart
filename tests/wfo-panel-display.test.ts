import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { formatNumber } from '../apps/web/src/i18n'
import { wfoModeLabelKey, wfoTitleKey } from '../apps/web/src/pine/wfo-panel-title'

const read = (path: string): string => readFileSync(join(process.cwd(), path), 'utf8')
const PANEL = read('apps/web/src/components/wfo-panel.vue')
const COLUMN = read('apps/web/src/components/optimiser-jobs-column.vue')
const BEST_CARD = read('apps/web/src/components/optimiser-best-card.vue')
const EN_TESTER = read('apps/web/src/i18n/locales/en/tester.ts')

// Simon's two display orders of 2027-01-02: the panel title names
// the job's actual mode, and the jobs live in ONE list whose
// executing entry carries the only live state — with every score
// rounded the same way.
describe('title by mode', () => {
  it('a quick (single-window) job is never titled walk-forward', () => {
    expect(wfoTitleKey('single-window')).toBe('tester.wfo.presetQuick')
    expect(wfoTitleKey('single-window')).not.toBe('tester.wfo.title')
    expect(wfoModeLabelKey('single-window')).toBe('tester.wfo.presetQuick')
  })

  it('only a real walk-forward job carries the walk-forward title', () => {
    expect(wfoTitleKey('walk-forward')).toBe('tester.wfo.title')
    expect(wfoModeLabelKey('walk-forward')).toBe('tester.wfo.title')
  })

  it('no job in view keeps the header neutral', () => {
    expect(wfoTitleKey(undefined)).toBe('tester.wfo.titleNeutral')
    expect(EN_TESTER).toContain("titleNeutral: 'Optimisation'")
  })

  it('the panel header renders the mode title, and the tester button is neutral', () => {
    expect(PANEL).toContain('{{ _panelTitle }}')
    expect(EN_TESTER).toContain("openButton: 'Optimiser'")
    expect(EN_TESTER).not.toContain("openButton: 'Walk-forward'")
  })
})

describe('score formatting', () => {
  it('a raw 13-decimal float is rounded to one decimal before it can render', () => {
    const rendered = formatNumber(21.44553839362953, {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    })
    expect(rendered).not.toContain('21.44553839362953')
    expect(rendered).toMatch(/^\d+[.,]\d$/)
  })

  it('no job row interpolates the raw sidecar best score', () => {
    expect(COLUMN).not.toContain("jobBest', { best: entry.progress.bestScore }")
    expect(COLUMN).toContain("t('tester.wfo.jobBestSoFar', { best: bestSoFarLabel(entry) })")
    expect(COLUMN).toContain('formatScore(best)')
    // The live fold best is labelled as the fold's, the card's as
    // the best so far — the two scopes never share one label.
    expect(COLUMN).toContain("t('tester.wfo.jobBestFold'")
  })
})

describe('one jobs view, one live state (job 6)', () => {
  it('the panel renders no live progress block outside the jobs list', () => {
    expect(PANEL).not.toContain('data-testid="wfo-progress"')
    expect(PANEL).not.toContain('data-testid="wfo-progress-bar"')
    expect(PANEL).not.toContain('data-testid="wfo-jobs"')
    expect(PANEL).not.toContain('data-testid="wfo-job-row"')
  })

  it('the column renders exactly one live detail block, in the executing entry', () => {
    expect(COLUMN.match(/data-testid="optimiser-live-detail"/g)).toHaveLength(1)
    expect(COLUMN).toContain('props.live?.jobId === entry.job.jobId')
    // Every panel surface hands the column the same live detail.
    expect(PANEL.match(/:live="_liveDetail"/g)?.length).toBeGreaterThanOrEqual(3)
  })

  it('a start mints a unique job id — the config hash keys results, not jobs', () => {
    expect(PANEL).not.toContain('jobId: configHash,')
    expect(PANEL).toContain('jobId: `${configHash}-${now.toString(36)}-')
    // And a refused second start surfaces the existing job
    // instead of executing in parallel.
    expect(PANEL).toContain("saved.error.kind === 'instance-busy'")
    expect(PANEL).toContain("t('tester.wfo.jobInstanceBusy')")
  })

  it('winning parameters read by their real input titles', () => {
    expect(BEST_CARD).toContain('props.inputTitles?.[id] ?? id')
    expect(PANEL).toContain(':input-titles="_inputTitles"')
  })
})
