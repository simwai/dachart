// Roadmap votes at the service layer: the catalogue lists every entry
// with its count, a browser votes once per feature, and shipped entries
// refuse votes — the rules the public landing page relies on.

import { beforeAll, describe, expect, it } from 'vitest'

import { createDatabase, migrateDatabase } from '../apps/server/src/db/client.js'
import { type Database } from '../apps/server/src/db/database.type.js'
import { RoadmapService } from '../apps/server/src/workspace/roadmap-service.js'
import { ROADMAP_FEATURES } from '../packages/shared/src/roadmap.js'

let roadmap: RoadmapService

beforeAll(async () => {
  const db: Database = createDatabase(':memory:')
  await migrateDatabase(db)
  roadmap = new RoadmapService(db)
})

describe('roadmap votes', () => {
  it('lists the whole catalogue in order with zero counts before any vote', async () => {
    const features = await roadmap.listFeatures()
    expect(features.map((feature) => feature.id)).toEqual(
      ROADMAP_FEATURES.map((feature) => feature.id),
    )
    expect(features.every((feature) => feature.votes === 0)).toBe(true)
  })

  it('serves a Spanish and Hindi title and description for every entry', async () => {
    const features = await roadmap.listFeatures()
    for (const feature of features) {
      expect(feature.titleEs.length).toBeGreaterThan(0)
      expect(feature.titleHi.length).toBeGreaterThan(0)
      expect(feature.descriptionEs.length).toBeGreaterThan(0)
      expect(feature.descriptionHi.length).toBeGreaterThan(0)
    }
  })

  it('counts a first vote and reports it as counted', async () => {
    const result = await roadmap.castVote('panel-api', 'browser-alpha-1234')
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.value).toEqual({ featureId: 'panel-api', votes: 1, counted: true })
    }
  })

  it('answers a repeat vote from the same browser without moving the count', async () => {
    const result = await roadmap.castVote('panel-api', 'browser-alpha-1234')
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.value).toEqual({ featureId: 'panel-api', votes: 1, counted: false })
    }
  })

  it('counts a second browser separately, per feature', async () => {
    const other = await roadmap.castVote('panel-api', 'browser-beta-5678')
    expect(other.ok && other.value.votes).toBe(2)
    const otherFeature = await roadmap.castVote('chart-events', 'browser-alpha-1234')
    expect(otherFeature.ok && otherFeature.value).toEqual({
      featureId: 'chart-events',
      votes: 1,
      counted: true,
    })
    const features = await roadmap.listFeatures()
    expect(features.find((feature) => feature.id === 'panel-api')?.votes).toBe(2)
    expect(features.find((feature) => feature.id === 'chart-events')?.votes).toBe(1)
  })

  it('rejects an unknown feature and a vote for a shipped one', async () => {
    const unknown = await roadmap.castVote('not-a-feature', 'browser-alpha-1234')
    expect(unknown.ok).toBe(false)
    if (!unknown.ok) {
      expect(unknown.error.status).toBe(404)
    }
    const shipped = await roadmap.castVote('guest-mode', 'browser-alpha-1234')
    expect(shipped.ok).toBe(false)
    if (!shipped.ok) {
      expect(shipped.error.status).toBe(400)
    }
  })
})
