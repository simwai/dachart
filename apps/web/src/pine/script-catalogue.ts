// The catalogue behind the Indicators modal: every script a user can
// put on a chart, grouped the way TradingView's dialog groups its
// library — the user's own scripts first, then the built-ins, then
// the free pack, then the community library. Community entries carry
// their author and their real boost count because the community API
// states both; a group with no entries is not returned at all, so the
// modal never renders an empty category.

import { type ScriptView } from '@dachart/shared/script-view.interface.js'
import { type PublicationSummaryView } from '@dachart/shared/publication-summary-view.interface.js'

import { FREE_PACK_SCRIPTS, SAMPLE_SCRIPTS } from './sample-scripts'

import { scriptKindOf } from './script-kind'

import { type ScriptCatalogueEntry } from './script-catalogue-entry.interface.js'

import { type ScriptCatalogueGroup } from './script-catalogue-group.interface.js'

export type ScriptCatalogueCategory = 'mine' | 'builtin' | 'free-pack' | 'community'

const CATEGORY_ORDER: readonly ScriptCatalogueCategory[] = [
  'mine',
  'builtin',
  'free-pack',
  'community',
]

/** Scripts DaChart itself ships (the built-in examples and the free
 * pack's programme readings) are DaChart's own work; the pack's author
 * ports name their author in the shipped title instead. */
const OWN_AUTHOR = 'DaChart'

const TRAILING_AUTHOR = /^(.*?)\s*\[([^\[\]]+)\]\s*$/

/**
 * Split a shipped pack name into its title and the author its trailing
 * bracket names. A name without a trailing bracket is returned whole
 * with no author. Only the last bracket can be the author: a leading
 * bracket (the strategy twin's "[Order]" prefix) is part of the title.
 */
export function splitAuthorBracket(name: string): { title: string; author?: string } {
  const match = TRAILING_AUTHOR.exec(name)
  if (match === null || match[1] === undefined || match[2] === undefined) {
    return { title: name }
  }
  return { title: match[1], author: match[2] }
}

export function buildScriptCatalogue(
  savedScripts: readonly ScriptView[],
  community: readonly PublicationSummaryView[] = [],
): readonly ScriptCatalogueEntry[] {
  const mine: ScriptCatalogueEntry[] = savedScripts.map((script) => ({
    key: `mine:${script.id}`,
    category: 'mine',
    name: script.name,
    title: script.name,
    kind: scriptKindOf(script.source),
    source: script.source,
    scriptId: script.id,
  }))
  const builtin: ScriptCatalogueEntry[] = SAMPLE_SCRIPTS.map((script) => ({
    key: `builtin:${script.id}`,
    category: 'builtin',
    name: script.name,
    title: script.name,
    author: OWN_AUTHOR,
    kind: scriptKindOf(script.source),
    source: script.source,
  }))
  const pack: ScriptCatalogueEntry[] = FREE_PACK_SCRIPTS.map((script) => {
    const split = splitAuthorBracket(script.name)
    return {
      key: `free-pack:${script.id}`,
      category: 'free-pack',
      name: script.name,
      title: split.title,
      // A pack entry without an author bracket is one of the
      // programme's own readings, so it carries DaChart's name.
      author: split.author ?? OWN_AUTHOR,
      kind: scriptKindOf(script.source),
      source: script.source,
      recommendation: script.recommendation,
      riskNote: script.riskNote,
    }
  })
  const communityEntries: ScriptCatalogueEntry[] = community.map((publication) => ({
    key: `community:${publication.id}`,
    category: 'community',
    name: publication.title,
    title: publication.title,
    author: publication.authorName,
    kind: publication.kind,
    // The feed ships summaries without source; the modal fetches the
    // publication detail (which carries it) when a row is picked.
    source: '',
    publicationId: publication.id,
    boosts: publication.boosts,
  }))
  return [...mine, ...builtin, ...pack, ...communityEntries]
}

/** The groups the modal's navigation offers, in navigation order,
 * with empty groups left out entirely. */
export function catalogueGroups(
  entries: readonly ScriptCatalogueEntry[],
): readonly ScriptCatalogueGroup[] {
  return CATEGORY_ORDER.map((category) => ({
    category,
    entries: entries.filter((entry) => entry.category === category),
  })).filter((group) => group.entries.length > 0)
}

/**
 * The shipped catalogue on its own — the built-in examples and the
 * free pack, without the user's scripts and without community
 * entries. The library search runs this beside the community search
 * so the internal indicators are findable from the same box: a search
 * that only covers newly published community scripts would miss the
 * scripts DaChart itself ships.
 */
export function searchShippedCatalogue(query: string): readonly ScriptCatalogueEntry[] {
  return filterScriptCatalogue(buildScriptCatalogue([]), query)
}

/**
 * Search matches the title and the author, case-insensitively; an
 * empty (or whitespace-only) query matches everything. Matching the
 * author matters because the pack is browsed by author as much as by
 * title ("the LonesomeTheBlue supertrend").
 */
export function filterScriptCatalogue(
  entries: readonly ScriptCatalogueEntry[],
  query: string,
): readonly ScriptCatalogueEntry[] {
  const needle = query.trim().toLowerCase()
  if (needle === '') {
    return entries
  }
  return entries.filter(
    (entry) =>
      entry.title.toLowerCase().includes(needle) ||
      (entry.author !== undefined && entry.author.toLowerCase().includes(needle)),
  )
}
