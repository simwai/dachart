import { describe, expect, it } from 'vitest'

import {
  MAX_INDICATOR_PANES,
  buildSubPaneStack,
} from '../apps/web/src/pine/build-sub-pane-stack.js'

describe('buildSubPaneStack', () => {
  it('admits an empty stack', () => {
    expect(buildSubPaneStack([])).toEqual({ admitted: [], capHit: false })
  })

  it('admits up to the cap without a refusal', () => {
    const ids = ['a', 'b', 'c', 'd', 'e', 'f']
    const stack = buildSubPaneStack(ids)
    expect(stack.admitted).toEqual(ids)
    expect(stack.capHit).toBe(false)
    expect(MAX_INDICATOR_PANES).toBe(6)
  })

  it('admits every loaded pane past the old cap: a study in the layout always renders', () => {
    // Regression (2027-01-02): the stack admitted only the first
    // six entries, so in a layout carrying more panel studies the
    // rest kept their legend rows but their panes never rendered,
    // and deleting one seated study admitted exactly one more.
    const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i']
    const stack = buildSubPaneStack(ids)
    expect(stack.admitted).toEqual(ids)
    expect(stack.capHit).toBe(false)
  })
})
