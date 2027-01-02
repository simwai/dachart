import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { createDatabase, migrateDatabase } from '../apps/server/src/db/client.js'
import { type Database } from '../apps/server/src/db/database.type.js'
import { CommunityService } from '../apps/server/src/workspace/community-service.js'
import { ScriptService } from '../apps/server/src/workspace/script-service.js'
import { UserEntity } from '../apps/server/src/db/user-entity.js'
import { type PublicationRecord } from '../apps/server/src/workspace/publication-record.interface.js'

const INDICATOR = 'study("Community Test")\nplot(close)'

async function seedUser(
  db: Database,
  email: string,
  displayName: string | undefined,
): Promise<number> {
  const now = String(Math.floor(Date.now() / 1000))
  const row = await db.getRepository(UserEntity).save({
    email,
    passwordHash: 'seeded-not-a-real-hash',
    displayName: displayName ?? null,
    createdAt: now,
    updatedAt: now,
  })
  return row.id
}

async function seedScript(scripts: ScriptService, userId: number, name: string): Promise<number> {
  const created = await scripts.create(userId, name, INDICATOR)
  if (!created.ok) {
    throw new Error('seed script creation failed')
  }
  return created.value.id
}

async function publishOk(
  community: CommunityService,
  userId: number,
  scriptId: number,
  title: string,
  symbols: readonly string[] = ['BINANCE:BTCUSDT'],
): Promise<PublicationRecord> {
  const result = await community.publish(userId, {
    scriptId,
    title,
    description: `About ${title}.`,
    symbols,
    licenceNote: 'Mozilla Public License 2.0',
    originalAuthor: undefined,
  })
  if (!result.ok) {
    throw new Error(`publish failed: ${result.error.title}`)
  }
  return result.value
}

describe('CommunityService', () => {
  let db: Database
  let scripts: ScriptService
  let community: CommunityService
  let adminCommunity: CommunityService
  let authorId: number
  let readerId: number
  let curatorId: number

  beforeAll(async () => {
    db = createDatabase(':memory:')
    await migrateDatabase(db)
    scripts = new ScriptService(db)
    community = new CommunityService(db, [])
    adminCommunity = new CommunityService(db, ['curator@dachart.test'])
    authorId = await seedUser(db, 'author@dachart.test', 'Ada Author')
    readerId = await seedUser(db, 'reader@dachart.test', undefined)
    curatorId = await seedUser(db, 'curator@dachart.test', 'DaChart')
  })

  afterAll(async () => {
    await db.destroy()
  })

  it('publishes an own script once and derives the detail view', async () => {
    const scriptId = await seedScript(scripts, authorId, 'First')
    const publication = await publishOk(community, authorId, scriptId, 'First Publication')
    expect(publication.title).toBe('First Publication')
    expect(publication.authorName).toBe('Ada Author')
    expect(publication.kind).toBe('indicator')
    expect(publication.boosts).toBe(0)
    expect(publication.source).toContain('Community Test')
    expect(publication.versions).toHaveLength(0)

    const duplicate = await community.publish(authorId, {
      scriptId,
      title: 'Again',
      description: 'Again.',
      symbols: [],
      licenceNote: 'MIT',
      originalAuthor: undefined,
    })
    expect(duplicate.ok).toBe(false)
    if (!duplicate.ok) {
      expect(duplicate.error.status).toBe(409)
    }

    const foreign = await community.publish(readerId, {
      scriptId,
      title: 'Not Mine',
      description: 'Not mine.',
      symbols: [],
      licenceNote: 'MIT',
      originalAuthor: undefined,
    })
    expect(foreign.ok).toBe(false)
  })

  it('edits inside the window and refuses after it', async () => {
    const scriptId = await seedScript(scripts, authorId, 'Editable')
    const publication = await publishOk(community, authorId, scriptId, 'Editable Publication')
    const edited = await community.edit(authorId, publication.id, {
      title: 'Edited Title',
      description: 'Edited description.',
      symbols: ['BINANCE:ETHUSDT'],
    })
    expect(edited.ok).toBe(true)
    if (edited.ok) {
      expect(edited.value.title).toBe('Edited Title')
      expect(edited.value.symbols).toEqual(['BINANCE:ETHUSDT'])
    }
    // Age the row past the 15-minute window directly in the table.
    const { PublicationEntity } = await import('../apps/server/src/db/publication-entity.js')
    const repo = db.getRepository(PublicationEntity)
    const row = await repo.findOne({ where: { id: publication.id } })
    if (row === null) {
      throw new Error('publication row missing')
    }
    await repo.save({ ...row, publishedAt: String(Math.floor(Date.now() / 1000) - 3600) })
    const late = await community.edit(authorId, publication.id, {
      title: 'Too Late',
      description: 'Too late.',
      symbols: [],
    })
    expect(late.ok).toBe(false)
    if (!late.ok) {
      expect(late.error.status).toBe(400)
      expect(late.error.title).toBe('Edit Window Closed')
    }
  })

  it('ships updates as version rows with release notes', async () => {
    const scriptId = await seedScript(scripts, authorId, 'Updatable')
    const publication = await publishOk(community, authorId, scriptId, 'Updatable Publication')
    const updated = await community.update(authorId, publication.id, {
      source: 'strategy("Community Test Strategy")\nstrategy.entry("L", strategy.long)',
      releaseNote: 'Now a strategy.',
    })
    expect(updated.ok).toBe(true)
    if (updated.ok) {
      expect(updated.value.kind).toBe('strategy')
      expect(updated.value.versions).toHaveLength(1)
      expect(updated.value.versions[0]?.note).toBe('Now a strategy.')
    }
    const foreign = await community.update(readerId, publication.id, {
      source: INDICATOR,
      releaseNote: 'Not mine.',
    })
    expect(foreign.ok).toBe(false)
  })

  it('toggles boosts per user and feeds sort by them', async () => {
    const first = await publishOk(
      community,
      authorId,
      await seedScript(scripts, authorId, 'Boost A'),
      'Boost A',
    )
    const second = await publishOk(
      community,
      authorId,
      await seedScript(scripts, authorId, 'Boost B'),
      'Boost B',
    )
    const on = await community.toggleBoost(readerId, first.id)
    expect(on.ok && on.value.boosted).toBe(true)
    expect(on.ok && on.value.boosts).toBe(1)
    await community.toggleBoost(authorId, first.id)
    const off = await community.toggleBoost(readerId, first.id)
    expect(off.ok && off.value.boosted).toBe(false)
    expect(off.ok && off.value.boosts).toBe(1)
    await community.toggleBoost(readerId, second.id)
    await community.toggleBoost(authorId, second.id)

    const top = await community.feed(
      { sort: 'top', symbol: undefined, onlySymbols: undefined, limit: 30 },
      readerId,
    )
    const topIds = top.map((entry) => entry.id)
    expect(topIds.indexOf(second.id)).toBeLessThan(topIds.indexOf(first.id))
    const fresh = await community.feed(
      { sort: 'new', symbol: undefined, onlySymbols: undefined, limit: 30 },
      readerId,
    )
    expect(fresh[0]?.id).toBe(second.id)
    const bySymbol = await community.feed(
      { sort: 'new', symbol: 'BINANCE:ETHUSDT', onlySymbols: undefined, limit: 30 },
      readerId,
    )
    expect(bySymbol.every((entry) => entry.symbols.includes('BINANCE:ETHUSDT'))).toBe(true)
    expect(bySymbol.length).toBeGreaterThan(0)
  })

  it('keeps comments flat, newest first, with author names', async () => {
    const publication = await publishOk(
      community,
      authorId,
      await seedScript(scripts, authorId, 'Commented'),
      'Commented Publication',
    )
    const added = await community.addComment(readerId, publication.id, 'First!')
    expect(added.ok).toBe(true)
    if (added.ok) {
      expect(added.value.authorName).toBe('reader')
    }
    await community.addComment(authorId, publication.id, 'Thanks.')
    const page = await community.listComments(publication.id, { cursor: undefined, limit: 10 })
    expect(page.ok).toBe(true)
    if (page.ok) {
      expect(page.value.items).toHaveLength(2)
      expect(page.value.items[0]?.body).toBe('Thanks.')
    }
    const detail = await community.detail(publication.id, readerId)
    expect(detail.ok && detail.value.comments).toBe(2)
  })

  it('hides reported publications for admins only', async () => {
    const publication = await publishOk(
      community,
      authorId,
      await seedScript(scripts, authorId, 'Reported'),
      'Reported Publication',
    )
    const reported = await community.report(readerId, publication.id, 'No credit given.')
    expect(reported.ok).toBe(true)
    const queueAsReader = await community.listReports(readerId)
    expect(queueAsReader.ok).toBe(false)
    const queue = await adminCommunity.listReports(curatorId)
    expect(queue.ok).toBe(true)
    if (queue.ok) {
      expect(queue.value.some((entry) => entry.publicationId === publication.id)).toBe(true)
    }
    const hidden = await adminCommunity.setHidden(curatorId, publication.id, true)
    expect(hidden.ok).toBe(true)
    const gone = await community.detail(publication.id, readerId)
    expect(gone.ok).toBe(false)
    const feed = await community.feed(
      { sort: 'new', symbol: undefined, onlySymbols: undefined, limit: 30 },
      readerId,
    )
    expect(feed.some((entry) => entry.id === publication.id)).toBe(false)
    const unhidden = await adminCommunity.setHidden(curatorId, publication.id, false)
    expect(unhidden.ok).toBe(true)
  })

  it('follows symbols idempotently and drives the following feed', async () => {
    const follow = await community.follow(readerId, 'BINANCE:SOLUSDT')
    expect(follow.ok).toBe(true)
    const again = await community.follow(readerId, 'BINANCE:SOLUSDT')
    expect(again.ok && follow.ok && again.value.id).toBe(follow.ok ? follow.value.id : -1)
    const tagged = await publishOk(
      community,
      authorId,
      await seedScript(scripts, authorId, 'Solana'),
      'Solana Publication',
      ['BINANCE:SOLUSDT'],
    )
    const symbols = await community.followedSymbols(readerId)
    const following = await community.feed(
      { sort: 'new', symbol: undefined, onlySymbols: symbols, limit: 30 },
      readerId,
    )
    expect(following.some((entry) => entry.id === tagged.id)).toBe(true)
    expect(
      following.every((entry) => entry.symbols.some((symbol) => symbols.includes(symbol))),
    ).toBe(true)
    const list = await community.listFollows(readerId)
    expect(list).toHaveLength(1)
    if (follow.ok) {
      const removed = await community.unfollow(readerId, follow.value.id)
      expect(removed.ok).toBe(true)
    }
  })

  it('searches publications and authors, and profiles carry totals', async () => {
    const found = await community.search('solana', readerId)
    expect(found.ok).toBe(true)
    if (found.ok) {
      expect(found.value.publications.some((entry) => entry.title === 'Solana Publication')).toBe(
        true,
      )
    }
    const byAuthor = await community.search('ada author', readerId)
    expect(byAuthor.ok).toBe(true)
    if (byAuthor.ok) {
      expect(byAuthor.value.authors.some((author) => author.id === authorId)).toBe(true)
    }
    const profile = await community.profile(authorId, readerId)
    expect(profile.ok).toBe(true)
    if (profile.ok) {
      expect(profile.value.profile.name).toBe('Ada Author')
      expect(profile.value.profile.scriptCount).toBe(profile.value.scripts.length)
      expect(profile.value.profile.scriptCount).toBeGreaterThanOrEqual(5)
      expect(profile.value.profile.totalBoosts).toBeGreaterThanOrEqual(3)
    }
    const empty = await community.search('   ', readerId)
    expect(empty.ok).toBe(false)
  })

  it('finds every script of an author by the author name alone', async () => {
    // Neither title contains the author's name: the match has to come
    // from the author entity, not the script text (the LuxAlgo case —
    // an author search that finds none of the author's own scripts
    // is the failure this guards).
    await publishOk(
      community,
      authorId,
      await seedScript(scripts, authorId, 'Momentum Plain'),
      'Momentum Plain',
    )
    await publishOk(
      community,
      authorId,
      await seedScript(scripts, authorId, 'Volatility Plain'),
      'Volatility Plain',
    )
    const found = await community.search('ada author', readerId)
    expect(found.ok).toBe(true)
    if (found.ok) {
      const titles = found.value.publications.map((entry) => entry.title)
      expect(titles).toContain('Momentum Plain')
      expect(titles).toContain('Volatility Plain')
      expect(found.value.authors.some((author) => author.id === authorId)).toBe(true)
    }
  })

  it('finds ports by their attributed original author', async () => {
    const scriptId = await seedScript(scripts, authorId, 'Ported VP')
    const published = await community.publish(authorId, {
      scriptId,
      title: 'Volume Profile Port',
      description: 'A port whose text never names its origin.',
      symbols: ['BINANCE:BTCUSDT'],
      licenceNote: 'Mozilla Public License 2.0',
      originalAuthor: 'ChartPrime',
    })
    expect(published.ok).toBe(true)
    const found = await community.search('chartprime', readerId)
    expect(found.ok).toBe(true)
    if (found.ok) {
      expect(found.value.publications.some((entry) => entry.title === 'Volume Profile Port')).toBe(
        true,
      )
    }
  })

  it('lists the whole public catalogue for the sitemap', async () => {
    const entries = await community.sitemapEntries()
    expect(entries.publications.length).toBeGreaterThanOrEqual(5)
    expect(entries.authors).toContain(authorId)
    expect(entries.publications.every((entry) => entry.id > 0)).toBe(true)
  })

  it('counts public detail reads as views, never the author\u2019s own', async () => {
    const publication = await publishOk(
      community,
      authorId,
      await seedScript(scripts, authorId, 'Counted'),
      'Counted Publication',
    )
    // publish() itself reads the detail back as the author: no view.
    expect(publication.views).toBe(0)

    const firstRead = await community.detail(publication.id, readerId)
    expect(firstRead.ok).toBe(true)
    if (firstRead.ok) {
      expect(firstRead.value.views).toBe(1)
    }
    const guestRead = await community.detail(publication.id, undefined)
    expect(guestRead.ok).toBe(true)
    if (guestRead.ok) {
      expect(guestRead.value.views).toBe(2)
    }
    const authorRead = await community.detail(publication.id, authorId)
    expect(authorRead.ok).toBe(true)
    if (authorRead.ok) {
      expect(authorRead.value.views).toBe(2)
    }
  })

  it('finds the caller\u2019s own publication of a script, and no one else\u2019s', async () => {
    const scriptId = await seedScript(scripts, authorId, 'Lookup')
    expect(await community.publicationForScript(authorId, scriptId)).toBeUndefined()
    const publication = await publishOk(community, authorId, scriptId, 'Lookup Publication')
    const own = await community.publicationForScript(authorId, scriptId)
    expect(own?.id).toBe(publication.id)
    expect(await community.publicationForScript(readerId, scriptId)).toBeUndefined()
  })

  it('removes a publication with its boosts and comments', async () => {
    const publication = await publishOk(
      community,
      authorId,
      await seedScript(scripts, authorId, 'Doomed'),
      'Doomed Publication',
    )
    await community.toggleBoost(readerId, publication.id)
    await community.addComment(readerId, publication.id, 'Bye.')
    const removed = await community.remove(authorId, publication.id)
    expect(removed.ok).toBe(true)
    const detail = await community.detail(publication.id, authorId)
    expect(detail.ok).toBe(false)
    const foreign = await community.remove(readerId, publication.id)
    expect(foreign.ok).toBe(false)
  })
})
