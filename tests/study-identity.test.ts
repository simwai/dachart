import { describe, expect, it } from 'vitest'

import {
  dedupeStudies,
  findIdenticalStudy,
  studyIdentityKey,
  type PaneStudyInstance,
} from '../packages/shared/src/layout.js'

const EMA_SOURCE = '//@version=5\nstrategy("EMA 50/200", overlay=true)'
const OTHER_SOURCE = '//@version=5\nstrategy("Other", overlay=true)'

function instance(partial: Partial<PaneStudyInstance>): PaneStudyInstance {
  return { name: 'Example — EMA 50/200 Strategy', source: EMA_SOURCE, ...partial }
}

describe('studyIdentityKey', () => {
  it('treats unset inputs and an empty record as the same configuration', () => {
    expect(studyIdentityKey(instance({}))).toBe(studyIdentityKey(instance({ inputs: {} })))
  })

  it('ignores the input record key order', () => {
    const a = instance({ inputs: { fast: 50, slow: 200 } })
    const b = instance({ inputs: { slow: 200, fast: 50 } })
    expect(studyIdentityKey(a)).toBe(studyIdentityKey(b))
  })

  it('separates configurations by source, inputs and tester properties', () => {
    const base = instance({ inputs: { fast: 50 } })
    expect(studyIdentityKey(instance({ source: OTHER_SOURCE, inputs: { fast: 50 } }))).not.toBe(
      studyIdentityKey(base),
    )
    expect(studyIdentityKey(instance({ inputs: { fast: 10 } }))).not.toBe(studyIdentityKey(base))
    expect(
      studyIdentityKey(
        instance({ inputs: { fast: 50 }, testerProperties: { initial_capital: 5000 } }),
      ),
    ).not.toBe(studyIdentityKey(base))
  })

  it('ignores the name and the library link', () => {
    const a = instance({ name: 'One name', scriptId: 'script-1' })
    const b = instance({ name: 'Another name', scriptId: 'script-2' })
    expect(studyIdentityKey(a)).toBe(studyIdentityKey(b))
  })
})

describe('findIdenticalStudy', () => {
  it('finds the first twin and nothing else', () => {
    const first = instance({ id: 'first', inputs: {} })
    const twin = instance({ id: 'twin', inputs: {} })
    const different = instance({ id: 'different', inputs: { fast: 10 } })
    const found = findIdenticalStudy([first, twin, different], instance({ inputs: {} }))
    expect(found?.id).toBe('first')
    expect(findIdenticalStudy([different], instance({ inputs: {} }))).toBeUndefined()
  })
})

describe('dedupeStudies', () => {
  it('drops later exact duplicates and keeps the first occurrence', () => {
    const studies = [
      instance({ id: 'ema-50-200-example', inputs: {} }),
      instance({ id: 'uuid-1', inputs: {} }),
      instance({ id: 'uuid-2', inputs: {} }),
    ]
    const result = dedupeStudies(studies)
    expect(result.map((study) => study.id)).toEqual(['ema-50-200-example'])
  })

  it('keeps a twin at different inputs and a different script', () => {
    const studies = [
      instance({ id: 'a', inputs: {} }),
      instance({ id: 'b', inputs: { fast: 10 } }),
      instance({ id: 'c', source: OTHER_SOURCE, inputs: {} }),
    ]
    const result = dedupeStudies(studies)
    expect(result.map((study) => study.id)).toEqual(['a', 'b', 'c'])
    expect(result).toBe(studies)
  })
})
