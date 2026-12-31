import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// Simon's 2026-12-30 screenshot (02:19): on the phone the
// "Nettogewinn" card read "-153,18 (-1…" -- the percent was cut
// mid-number -- and the incl.-funding card's label ellipsised to
// "Nettogewinn …" over the same absolute value, so the percent
// card was unreadable as such. Two mechanisms: the value element
// carried `truncate`, and the two metrics that pair an absolute
// with a percent (net profit, max drawdown) concatenated them
// into one string that outgrew a phone card (~92px of content
// width at 360px for a three-column grid). The contract pinned
// here: a metric VALUE is never ellipsised or clipped -- the
// percent stacks on its own line under the absolute, and both
// lines may wrap anywhere, so even a million-range value renders
// complete; a LABEL may ellipsise, but only with the full label
// in its title. These are source properties, so they are pinned
// the way the other layout contracts are.
const TESTER = readFileSync(
  join(process.cwd(), 'apps/web/src/components/strategy-tester.vue'),
  'utf8',
)

function openingTag(source: string, testid: string): string {
  const match = new RegExp(`<[a-z]+[^>]*data-testid="${testid}"[^>]*>`).exec(source)
  return match?.[0] ?? ''
}

// The metrics grid's value element is the file's only <dd>; its
// opening tag runs over several lines up to the first ">".
function valueTag(source: string): string {
  return /<dd[\s\S]*?>/.exec(source)?.[0] ?? ''
}

describe('tester metric values never clip (2026-12-30)', () => {
  it('puts no truncate, nowrap or overflow hidden on the value element', () => {
    const tag = valueTag(TESTER)
    expect(tag.length).toBeGreaterThan(0)
    expect(tag).not.toContain('truncate')
    expect(tag).not.toContain('whitespace-nowrap')
    expect(tag).not.toContain('overflow-hidden')
  })

  it('renders the value as a block that may wrap anywhere instead of spilling', () => {
    const span = /<span[^>]*>\{\{ cell\.display \}\}<\/span>/.exec(TESTER)?.[0] ?? ''
    expect(span).toContain('block')
    expect(span).toContain('wrap-anywhere')
    expect(span).not.toContain('truncate')
  })

  it('stacks the percent companion on its own line under the value', () => {
    const sub = openingTag(TESTER, 'tester-metric-subvalue')
    expect(sub.length).toBeGreaterThan(0)
    expect(sub).toContain('v-if="cell.subDisplay !== undefined"')
    expect(sub).toContain('block')
    expect(sub).toContain('wrap-anywhere')
    expect(sub).not.toContain('truncate')
  })

  it('feeds the stacked line from the cells instead of a concatenated string', () => {
    expect(TESTER).toContain('display: format(m.netProfit)')
    expect(TESTER).toContain('subDisplay: netSubDisplay')
    expect(TESTER).toContain('subDisplay: drawdownSubDisplay')
    // The old single-string pair is gone as a cell display.
    expect(TESTER).not.toContain('display: netDisplay')
  })

  it('keeps the full label available where the label ellipsises', () => {
    const label =
      /<span class="truncate"[^>]*>\{\{ cell\.label \}\}<\/span>/.exec(TESTER)?.[0] ?? ''
    expect(label).toContain(':title="cell.title ?? cell.label"')
  })

  it("keeps the percent in the info dialog's combined reading", () => {
    expect(TESTER).toContain('_infoCell.subDisplay')
  })
})
