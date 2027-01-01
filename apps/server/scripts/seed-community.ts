/**
 * Seed the community library with the curated catalogue: the 16
 * licence-clean free-pack scripts, the two improved MPL ports and
 * the seven near-miss strategy editions (research jobs 335/346/
 * 348/345 and, after the 2027-01-02 licence ruling, 340/334/338)
 * and the six House Risk Editions of the programme readings,
 * published under the official DaChart curation account with
 * the real authors credited and the licence noted on every
 * page. Every description carries the entry's risk note, the
 * same label the pack shows in the app.
 *
 * STAGING ONLY. This writes real rows into the database named by
 * DACHART_DB_URL; run it against the staging database to verify the
 * library end to end. It is idempotent: a title the curator already
 * published is skipped, so re-running never duplicates the shelf.
 *
 * Run: DACHART_DB_URL=/path/to/staging.db pnpm --filter @dachart/server seed:community
 */
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { createDatabase, epochSecondsNow, migrateDatabase } from '../src/db/client.js'
import { PublicationEntity } from '../src/db/publication-entity.js'
import { ScriptEntity } from '../src/db/script-entity.js'
import { UserEntity } from '../src/db/user-entity.js'
import { CommunityService } from '../src/workspace/community-service.js'
import { ScriptService } from '../src/workspace/script-service.js'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const FREE_PACK_DIR = join(ROOT, 'apps/web/src/pine/free-pack')
const PORTS_DIR = join(ROOT, 'apps/web/src/pine/community-ports')

const CURATOR_EMAIL = 'community@dachart.local'
const MPL = 'Mozilla Public License 2.0'
const MPL_DEFAULT =
  'Mozilla Public License 2.0 (TradingView open-source default for header-less publications)'

interface SeedEntry {
  readonly file: string
  readonly title: string
  readonly author: string | undefined
  /** The publication credits this author as the original author. */
  readonly originalAuthor: string | undefined
  readonly licenceNote: string
  readonly description: string
  readonly symbols: readonly string[]
  readonly pick: boolean
  readonly dir: string
}

const BTC = ['BINANCE:BTCUSDT'] as const
const BTC_ETH = ['BINANCE:BTCUSDT', 'BINANCE:ETHUSDT'] as const

function pack(
  file: string,
  title: string,
  author: string,
  licenceNote: string,
  description: string,
  pick = false,
): SeedEntry {
  return {
    file,
    title,
    author,
    originalAuthor: author,
    licenceNote,
    description,
    symbols: BTC_ETH,
    pick,
    dir: FREE_PACK_DIR,
  }
}

function own(file: string, title: string, description: string): SeedEntry {
  return {
    file,
    title,
    author: 'DaChart',
    originalAuthor: undefined,
    licenceNote: MPL,
    description,
    symbols: BTC,
    pick: false,
    dir: FREE_PACK_DIR,
  }
}

const ENTRIES: readonly SeedEntry[] = [
  pack(
    'squeeze-momentum-lazybear.pine',
    'Squeeze Momentum Indicator',
    'LazyBear',
    MPL_DEFAULT,
    "LazyBear's squeeze momentum: Bollinger Bands inside Keltner Channels mark the squeeze, and the momentum histogram colours the release. Published open source under MPL 2.0 as part of the DaChart curated library. Risk note: this is an indicator — it places no orders and has no risk management.",
    true,
  ),
  pack(
    'ut-bot-alerts-quantnomad.pine',
    'UT Bot Alerts',
    'QuantNomad',
    MPL_DEFAULT,
    "QuantNomad's UT Bot: an ATR trailing stop over the price that flips with the trend and marks buys and sells where the stop is crossed. Published open source under MPL 2.0 as part of the DaChart curated library. Risk note: this is a signal indicator — it places no orders and has no risk management.",
    true,
  ),
  pack(
    'msb-order-block-emrekb.pine',
    'Market Structure Break & Order Block',
    'EmreKb',
    MPL,
    "EmreKb's market structure tool: zigzag swings, breaks of structure, and the order blocks they leave behind, drawn on the chart. Published open source under MPL 2.0 as part of the DaChart curated library. Risk note: this is an indicator — it places no orders and has no risk management.",
  ),
  pack(
    'support-resistance-channels-ltb.pine',
    'Support Resistance Channels',
    'LonesomeTheBlue',
    MPL,
    "LonesomeTheBlue's support and resistance channels, built from pivot clusters. Published open source under MPL 2.0 as part of the DaChart curated library. Risk note: this is an indicator — it places no orders and has no risk management.",
  ),
  pack(
    'high-volume-boxes-chartprime.pine',
    'Support and Resistance (High Volume Boxes)',
    'ChartPrime',
    MPL,
    "ChartPrime's high-volume boxes: the price zones where volume concentrated, drawn as support and resistance boxes. Published open source under MPL 2.0 as part of the DaChart curated library. Risk note: this is an indicator — it places no orders and has no risk management.",
  ),
  pack(
    'volume-profile-fixed-range-ltb.pine',
    'Volume Profile / Fixed Range',
    'LonesomeTheBlue',
    MPL,
    "LonesomeTheBlue's fixed-range volume profile: the distribution of traded volume over a chosen range, with its point of control. Published open source under MPL 2.0 as part of the DaChart curated library. Risk note: this is an indicator — it places no orders and has no risk management.",
  ),
  pack(
    'adx-and-di-beikabuoyaji.pine',
    'ADX and DI',
    'BeikabuOyaji',
    MPL,
    "BeikabuOyaji's ADX and DI reading: trend strength and directional pressure in one panel. Published open source under MPL 2.0 as part of the DaChart curated library. Risk note: this is an indicator — it places no orders and has no risk management.",
  ),
  pack(
    'alphatrend-kivancozbilgic.pine',
    'AlphaTrend',
    'KivancOzbilgic',
    MPL,
    "KivancOzbilgic's AlphaTrend: a volatility-banded trend line that combines ATR with momentum confirmation. Published open source under MPL 2.0 as part of the DaChart curated library. Risk note: this is a signal indicator — it places no orders and has no risk management.",
  ),
  pack(
    'supertrend-kivancozbilgic.pine',
    'SuperTrend',
    'KivancOzbilgic',
    MPL,
    "KivancOzbilgic's SuperTrend: the ATR band trend follower in its widely used form. Published open source under MPL 2.0 as part of the DaChart curated library. Risk note: this is a signal indicator — it places no orders and has no risk management.",
  ),
  pack(
    'pivot-point-supertrend-ltb.pine',
    'Pivot Point SuperTrend',
    'LonesomeTheBlue',
    MPL,
    "LonesomeTheBlue's Pivot Point SuperTrend: a SuperTrend whose bands anchor to pivot points instead of raw extremes. Published open source under MPL 2.0 as part of the DaChart curated library. Risk note: this is a signal indicator — it places no orders and has no risk management.",
    true,
  ),
  pack(
    'pivot-point-supertrend-strategy-ltb.pine',
    'Pivot Point SuperTrend Strategy',
    'LonesomeTheBlue',
    MPL,
    "The strategy twin of LonesomeTheBlue's Pivot Point SuperTrend: the same bands, wired to entries and exits so the tester can judge it. Published open source under MPL 2.0 as part of the DaChart curated library. Risk note: this strategy has no stop loss, no take profit and no trailing stop — it exits only on the trend flip. The House Risk Edition published next to it adds the hard exits and risk-based sizing.",
  ),
  own(
    'macd-zero-cross-state.pine',
    'MACD Zero-Cross State',
    "A DaChart programme reading of the MACD: the histogram state around the zero cross, coded as a state indicator. One of the research programme's own readings, shipped as a free teaser next to the author ports. Risk note: the exits are an example risk setup — a fixed ATR stop and a fixed target, no trailing stop, full-equity sizing. The House Risk Edition published next to it carries the full house geometry.",
  ),
  own(
    'candlestick-trend-confirmed.pine',
    'Candlestick Trend Confirmed',
    "A DaChart programme reading: candlestick patterns counted only when the surrounding trend confirms them. One of the research programme's own readings, shipped as a free teaser next to the author ports. Risk note: the exits are an example risk setup — a fixed ATR stop and a fixed target, no trailing stop, full-equity sizing. The House Risk Edition published next to it carries the full house geometry.",
  ),
  own(
    'cm-pivot-filtered-break.pine',
    'Pivot Filtered Break',
    "A DaChart programme reading in the spirit of ChrisMoody's pivot work: pivot breaks that must pass a filter before they count. One of the research programme's own readings, shipped as a free teaser next to the author ports. Risk note: the exits are an example risk setup — a fixed ATR stop and a fixed target, no trailing stop, full-equity sizing. The House Risk Edition published next to it carries the full house geometry.",
  ),
  own(
    'hull-suite-state.pine',
    'Hull Suite State',
    "A DaChart programme reading of the Hull suite: the Hull moving average family reduced to a trend state. One of the research programme's own readings, shipped as a free teaser next to the author ports. Risk note: the exits are an example risk setup — a fixed ATR stop and a fixed target, no trailing stop, full-equity sizing. The House Risk Edition published next to it carries the full house geometry.",
  ),
  own(
    'parabolic-sar-state.pine',
    'Parabolic SAR State',
    "A DaChart programme reading of the Parabolic SAR: its dots reduced to a long/short state series. One of the research programme's own readings, shipped as a free teaser next to the author ports. Risk note: the exits are an example risk setup — a fixed ATR stop and a fixed target, no trailing stop, full-equity sizing. The House Risk Edition published next to it carries the full house geometry.",
  ),
  {
    file: 'ajma-state-house-risk.pine',
    title: 'AJMA State — House Risk Edition',
    author: 'DaChart',
    originalAuthor: 'Loxx',
    licenceNote: MPL,
    description:
      "A DaChart strategy edition of the research programme's state reading of Loxx's ATR-Adaptive JMA: long while the filter's coded trend latch is up, short while it is down. House risk geometry: a fixed target and a trailing stop anchored on the fill, position size computed from the risk. Filed Tier 2 in the programme (job 335) with stated reservations: the measured book is short-led and belongs to the MA-state cluster. A research result is not a promise of future performance. Original indicator by Loxx, published open source under MPL 2.0. Risk note: this is the full house risk setup.",
    symbols: BTC_ETH,
    pick: false,
    dir: FREE_PACK_DIR,
  },
  {
    file: 'coral-state-house-risk.pine',
    title: 'Coral Trend State — House Risk Edition',
    author: 'DaChart',
    originalAuthor: 'LazyBear',
    licenceNote: MPL,
    description:
      "A DaChart strategy edition of the research programme's state reading of LazyBear's Coral Trend: long while the Coral line rises, short while it falls. House risk geometry: a fixed target and a trailing stop anchored on the fill, position size computed from the risk. Filed Tier 2 in the programme (job 346) with stated reservations: the measured book is short-led and correlates with the MA-state cluster. A research result is not a promise of future performance. Original indicator by LazyBear, published open source under MPL 2.0. Risk note: this is the full house risk setup.",
    symbols: BTC_ETH,
    pick: false,
    dir: FREE_PACK_DIR,
  },
  {
    file: 'cdf-follow-house-risk.pine',
    title: 'CDF Follow — House Risk Edition',
    author: 'DaChart',
    originalAuthor: 'Kocurekc',
    licenceNote: MPL,
    description:
      "A DaChart strategy edition of the research programme's follow reading of Kocurekc's Cumulative Distribution Function: long in the upper significance zone of the t-CDF series, short in the lower zone, flat between. House risk geometry: a fixed target and a trailing stop anchored on the fill, position size computed from the risk. Filed Tier 2 in the programme (job 348) with stated reservations: the measured book is short-led and belongs to the MA-state cluster. A research result is not a promise of future performance. Original study by Kocurekc, published open source under MPL 2.0. Risk note: this is the full house risk setup.",
    symbols: BTC_ETH,
    pick: false,
    dir: FREE_PACK_DIR,
  },
  {
    file: 'wvf-up-follow-house-risk.pine',
    title: 'VIX Fix Up-Follow (Short) — House Risk Edition',
    author: 'DaChart',
    originalAuthor: 'Capissimo',
    licenceNote: MPL_DEFAULT,
    description:
      "A DaChart strategy edition of the research programme's follow reading of Capissimo's Combo Williams VIX Fix: short-only, opening a short on the UP leg's capitulation signals (formula variant 1) — the continuation reading, against the author's bottom-fishing intent, whose own reading the programme measured as dead. House risk geometry: a fixed target and a trailing stop anchored on the fill, position size computed from the risk. Filed Tier 2 in the programme (job 345) with stated reservations: short-only, and the most recent measured year is negative. A research result is not a promise of future performance. Original indicator by Capissimo, published open source under MPL 2.0. Risk note: this is the full house risk setup.",
    symbols: BTC_ETH,
    pick: false,
    dir: FREE_PACK_DIR,
  },
  {
    file: 'blackman-state-house-risk.pine',
    title: 'Blackman Filter State — House Risk Edition',
    author: 'DaChart',
    originalAuthor: undefined,
    licenceNote: MPL_DEFAULT,
    description:
      "A DaChart strategy edition of the research programme's state reading of the anonymous Blackman Filter study: long while the close sits above the Blackman-window FIR line, short while below. House risk geometry: a fixed target and a trailing stop anchored on the fill, position size computed from the risk. Filed Tier 2 in the programme (job 340) with stated reservations: every traded reading is the programme's translation of a display-only series (no vendor strategy exists), the measured years are 2025-led, and the book belongs to the crowded single-MA family. A research result is not a promise of future performance. Original study by an anonymous author, published open source on TradingView without a licence header; used under MPL 2.0, TradingView's default for such publications. Risk note: this is the full house risk setup.",
    symbols: BTC_ETH,
    pick: false,
    dir: FREE_PACK_DIR,
  },
  {
    file: 'asc-state-lag3-house-risk.pine',
    title: 'Slow Candlestick RSI State (Lag 3) — House Risk Edition',
    author: 'DaChart',
    originalAuthor: 'Apirine',
    licenceNote: MPL_DEFAULT,
    description:
      "A DaChart strategy edition of the research programme's lagged state reading of Apirine's Slow Candlestick RSI (ChuckBanger modification), built into the pack on an explicit decision with its construction caveat stated openly: the study's two RSI curves are mathematically one and the same series, so the filed lead reading compares the RSI against its own value 3 bars earlier (a self-comparison), and its measured +0.1601R average per trade (t 8.09, job 334) carries exactly that caveat. House risk geometry: a fixed target and a trailing stop anchored on the fill, position size computed from the risk. A research result is not a promise of future performance. Original study by Apirine in ChuckBanger's modification, published open source on TradingView without a licence header; used under MPL 2.0, TradingView's default for such publications. Risk note: this is the full house risk setup.",
    symbols: BTC_ETH,
    pick: false,
    dir: FREE_PACK_DIR,
  },
  {
    file: 'alac-break2-house-risk.pine',
    title: 'ALAC Break 2 — House Risk Edition',
    author: 'DaChart',
    originalAuthor: undefined,
    licenceNote: MPL_DEFAULT,
    description:
      "A DaChart strategy edition of the research programme's break reading of the Auto-Length Adaptive Channels: a close crossing over the x1.5 averaged band opens a long, a close crossing under it opens a short, at the SMMA base reading only (the source's other moving-average types are untested and not offered). The source's imported library (gotbeatz26107/ma_) is itself a TradingView open-source publication; the two functions this reading needs are inlined. House risk geometry: a fixed target and a trailing stop anchored on the fill, position size computed from the risk. Filed Tier 2 in the programme (job 338) with stated reservations: the auto-length leg carries nothing measurable, and the measured book has a short tilt. A research result is not a promise of future performance. Original indicator published open source on TradingView without a licence header (author not named in the source); used under MPL 2.0, TradingView's default for such publications. Risk note: this is the full house risk setup.",
    symbols: BTC_ETH,
    pick: false,
    dir: FREE_PACK_DIR,
  },
  {
    file: 'volume-profile-pivot-levels-chartprime-fixed.pine',
    title: 'Volume Profile — Pivot Levels (improved edition)',
    author: 'DaChart',
    originalAuthor: 'ChartPrime',
    licenceNote: MPL,
    description:
      "An improved edition of ChartPrime's volume-profile pivot levels. The improvement: the original computed each bin's delta from the wrong volume element (the delta array was written outside its bin-range check, reading an unindexed series), so the delta profile did not describe the bins it was drawn for. This edition computes the delta per bin from that bin's own volume. Original by ChartPrime, published open source under MPL 2.0. Risk note: this is an indicator — it places no orders and has no risk management.",
    symbols: BTC_ETH,
    pick: true,
    dir: PORTS_DIR,
  },
  {
    file: 'volume-sentiment-breakout-channels-algoalpha-fixed.pine',
    title: 'Volume Sentiment — Breakout Channels (improved edition)',
    author: 'DaChart',
    originalAuthor: 'AlgoAlpha',
    licenceNote: MPL,
    description:
      "An improved edition of AlgoAlpha's volume-sentiment breakout channels. The improvement: the original's three alertconditions and its breakout markers fired on the forming candle, so an alert could trigger on a channel break that the closed bar took back. In this edition every alert and marker hangs on barstate.isconfirmed-gated copies of the signals. Original by AlgoAlpha, published open source under MPL 2.0. Risk note: this is a signal indicator — it places no orders and has no risk management.",
    symbols: BTC_ETH,
    pick: true,
    dir: PORTS_DIR,
  },
  own(
    'macd-zero-cross-state-house-risk.pine',
    'MACD Zero-Cross State — House Risk Edition',
    "DaChart's house-risk edition of the MACD Zero-Cross State reading above: the same entries, with the house risk geometry the example version does not carry — a stop and a target anchored on the actual fill, a trailing stop that follows the best close at the entry distance, and a position sized from the risk (1% of equity) instead of the full equity. Risk note: this is the full house risk setup.",
  ),
  own(
    'candlestick-trend-confirmed-house-risk.pine',
    'Candlestick Trend Confirmed — House Risk Edition',
    "DaChart's house-risk edition of the Candlestick Trend Confirmed reading above: the same entries, with the house risk geometry the example version does not carry — a stop and a target anchored on the actual fill, a trailing stop that follows the best close at the entry distance, and a position sized from the risk (1% of equity) instead of the full equity. Risk note: this is the full house risk setup.",
  ),
  own(
    'pivot-filtered-break-house-risk.pine',
    'Pivot Filtered Break — House Risk Edition',
    "DaChart's house-risk edition of the Pivot Filtered Break reading above: the same entries, with the house risk geometry the example version does not carry — a stop and a target anchored on the actual fill, a trailing stop that follows the best close at the entry distance, and a position sized from the risk (1% of equity) instead of the full equity. Risk note: this is the full house risk setup.",
  ),
  own(
    'hull-suite-state-house-risk.pine',
    'Hull Suite State — House Risk Edition',
    "DaChart's house-risk edition of the Hull Suite State reading above: the same entries, with the house risk geometry the example version does not carry — a stop and a target anchored on the actual fill, a trailing stop that follows the best close at the entry distance, and a position sized from the risk (1% of equity) instead of the full equity. Risk note: this is the full house risk setup.",
  ),
  own(
    'parabolic-sar-state-house-risk.pine',
    'Parabolic SAR State — House Risk Edition',
    "DaChart's house-risk edition of the Parabolic SAR State reading above: the same entries, with the house risk geometry the example version does not carry — a stop and a target anchored on the actual fill, a trailing stop that follows the best close at the entry distance, and a position sized from the risk (1% of equity) instead of the full equity. Risk note: this is the full house risk setup.",
  ),
  {
    file: 'pivot-point-supertrend-strategy-house-risk.pine',
    title: 'Pivot Point SuperTrend Strategy — House Risk Edition',
    author: 'DaChart',
    originalAuthor: 'LonesomeTheBlue',
    licenceNote: MPL,
    description:
      "DaChart's house-risk edition of LonesomeTheBlue's Pivot Point SuperTrend strategy. The construction and the entry flips are the author's; the edition adds what the original does not have — a hard stop and a fixed target anchored on the actual fill, a trailing stop that follows the best close at the entry distance, and a position sized from the risk (1% of equity). After a hard stop or target exit the edition stays flat until the next trend change instead of re-entering the same trend. Original by LonesomeTheBlue, published open source under MPL 2.0. Risk note: this is the full house risk setup.",
    symbols: BTC_ETH,
    pick: false,
    dir: FREE_PACK_DIR,
  },
]

async function main(): Promise<void> {
  const dbUrl = process.env['DACHART_DB_URL']
  if (dbUrl === undefined || dbUrl === '') {
    console.error('DACHART_DB_URL is required (the staging database path).')
    process.exitCode = 1
    return
  }
  const db = createDatabase(dbUrl)
  await migrateDatabase(db)
  const users = db.getRepository(UserEntity)
  let curator = await users.findOne({ where: { email: CURATOR_EMAIL } })
  if (curator === null) {
    const now = epochSecondsNow()
    curator = await users.save({
      email: CURATOR_EMAIL,
      passwordHash: 'seeded-account-login-disabled',
      displayName: 'DaChart',
      createdAt: now,
      updatedAt: now,
    })
    console.log(`curator created: ${CURATOR_EMAIL} (id ${curator.id})`)
  }
  const scripts = new ScriptService(db)
  const community = new CommunityService(db, [])
  const publications = db.getRepository(PublicationEntity)
  let published = 0
  let skipped = 0
  for (const entry of ENTRIES) {
    const source = readFileSync(join(entry.dir, entry.file), 'utf8')
    const existingScript = await db
      .getRepository(ScriptEntity)
      .findOne({ where: { userId: curator.id, name: entry.title } })
    let scriptId = existingScript?.id
    if (scriptId === undefined) {
      const created = await scripts.create(curator.id, entry.title, source)
      if (!created.ok) {
        throw new Error(`script create failed for ${entry.title}: ${created.error.title}`)
      }
      scriptId = created.value.id
    }
    const result = await community.publish(curator.id, {
      scriptId,
      title: entry.title,
      description: entry.description,
      symbols: entry.symbols,
      licenceNote: entry.licenceNote,
      originalAuthor: entry.originalAuthor,
    })
    if (!result.ok) {
      if (result.error.status === 409) {
        // With SEED_UPDATE_DESCRIPTIONS=1, a re-run also refreshes
        // the description of an already-published entry (the risk
        // notes were added to every description after the first
        // seed). Without the flag the seed stays purely additive.
        if (process.env['SEED_UPDATE_DESCRIPTIONS'] === '1') {
          const existing = await publications.findOne({
            where: { userId: curator.id, title: entry.title },
          })
          if (existing !== null && existing.description !== entry.description) {
            await publications.update({ id: existing.id }, { description: entry.description })
            console.log(`description updated: ${entry.title}`)
          }
        }
        skipped += 1
        continue
      }
      throw new Error(`publish failed for ${entry.title}: ${result.error.title}`)
    }
    if (entry.pick) {
      await publications.update({ id: result.value.id }, { editorsPick: 1 })
    }
    published += 1
    console.log(`published: ${entry.title}`)
  }
  console.log(`done: ${published} published, ${skipped} already present`)
  await db.destroy()
}

await main()
