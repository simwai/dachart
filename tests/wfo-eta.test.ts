import { describe, expect, it } from 'vitest'

import { formatWfoDuration, wfoEta } from '../apps/web/src/pine/wfo-eta'

// Simon's screenshot case (2027-01-02): 2:24 elapsed, 94 of
// 15,191 evaluations done, and the panel claimed "about 407:45
// left" from a one-probe extrapolation. The estimate now comes
// from the measured rate only.
describe('wfoEta', () => {
  it('projects a duration from the measured rate, not the probe', () => {
    const eta = wfoEta(144_000, 94, 15_191)
    expect(eta.kind).toBe('duration')
    if (eta.kind === 'duration') {
      // 144 s / 94 evaluations x 15,097 left ≈ 6.4 hours — long,
      // but the measured truth, not a 407-hour fantasy.
      expect(eta.remainingMs).toBeGreaterThan(6 * 3_600_000)
      expect(eta.remainingMs).toBeLessThan(7 * 3_600_000)
    }
  })

  it('shows the rate instead of a fantasy duration past the plausible bound', () => {
    // 30 s per evaluation over 15,171 remaining ≈ 126 hours.
    const eta = wfoEta(600_000, 20, 15_191)
    expect(eta).toEqual({ kind: 'rate', perMinute: 2, remaining: 15_171 })
  })

  it('waits for a real sample before projecting anything', () => {
    expect(wfoEta(5_000, 3, 500)).toEqual({ kind: 'sampling' })
    expect(wfoEta(0, 50, 500)).toEqual({ kind: 'sampling' })
  })

  it('is done when nothing remains', () => {
    expect(wfoEta(60_000, 500, 500)).toEqual({ kind: 'done' })
    expect(wfoEta(60_000, 0, 0)).toEqual({ kind: 'done' })
  })
})

describe('formatWfoDuration', () => {
  it('renders m:ss past a minute and bare seconds below it', () => {
    expect(formatWfoDuration(0)).toBe('0s')
    expect(formatWfoDuration(9_000)).toBe('9s')
    expect(formatWfoDuration(65_000)).toBe('1:05')
    expect(formatWfoDuration(3_900_000)).toBe('65:00')
  })
})
