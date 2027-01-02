// The guest workspace is the whole account-shaped state of a visitor
// who never signed in: layouts, their drawings, saved scripts and the
// watchlist. It lives in this browser's local storage under one key,
// validated on the way in with the same schemas the API answers with,
// so a guest record and a server record are interchangeable -- the
// migration on sign-in relies on exactly that.

import { from } from 'super-result'
import { z } from 'zod'
import {
  layoutViewSchema,
  scriptViewSchema,
  watchlistItemViewSchema,
} from '@dachart/shared/api-types.js'
import { type LayoutView } from '@dachart/shared/layout-view.interface.js'
import { type ScriptView } from '@dachart/shared/script-view.interface.js'
import { type WatchlistItemView } from '@dachart/shared/watchlist-item-view.interface.js'
import { drawingSchema, type Drawing } from '@dachart/shared/drawing.js'
import { type GuestWorkspace } from './guest-workspace.interface'

const STORAGE_KEY = 'dachart.guest.workspace.v1'

// A corrupt collection degrades to empty instead of discarding the
// rest of the workspace with it (the breakpoint map's rule).
const guestWorkspaceSchema = z.object({
  layouts: z.array(layoutViewSchema).catch([]),
  drawingsByLayout: z.record(z.string(), z.array(drawingSchema)).catch({}),
  scripts: z.array(scriptViewSchema).catch([]),
  watchlist: z.array(watchlistItemViewSchema).catch([]),
})

export function emptyGuestWorkspace(): GuestWorkspace {
  return { layouts: [], drawingsByLayout: {}, scripts: [], watchlist: [] }
}

export function parseGuestWorkspace(raw: string | null): GuestWorkspace {
  if (raw === null) {
    return emptyGuestWorkspace()
  }
  const parsed = from((): unknown => JSON.parse(raw))
  if (!parsed.ok) {
    return emptyGuestWorkspace()
  }
  const result = guestWorkspaceSchema.safeParse(parsed.value)
  return result.success ? result.data : emptyGuestWorkspace()
}

export function loadGuestWorkspace(): GuestWorkspace {
  const stored = from(() => window.localStorage.getItem(STORAGE_KEY))
  return parseGuestWorkspace(stored.ok ? stored.value : null)
}

export function saveGuestWorkspace(workspace: GuestWorkspace): void {
  // Storage full or blocked (private mode): the in-memory state of the
  // stores still carries the session, only the reload survival is lost.
  void from(() => {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(workspace))
  })
}

export function clearGuestWorkspace(): void {
  void from(() => {
    window.localStorage.removeItem(STORAGE_KEY)
  })
}

/**
 * Work worth migrating is anything the guest actually saved: a layout
 * entry only exists after an edit triggered a save, so a non-empty
 * collection always means real work, never the seeded defaults.
 */
export function guestWorkspaceHasWork(workspace: GuestWorkspace): boolean {
  return (
    workspace.layouts.length > 0 ||
    workspace.scripts.length > 0 ||
    workspace.watchlist.length > 0 ||
    Object.values(workspace.drawingsByLayout).some((drawings) => drawings.length > 0)
  )
}

export function newGuestId(): string {
  const uuid = from(() => crypto.randomUUID())
  if (uuid.ok) {
    return uuid.value
  }
  return `guest-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e9).toString(36)}`
}

/** Epoch seconds as a string, the wire format the views carry. */
export function guestTimestamp(): string {
  return String(Math.floor(Date.now() / 1000))
}

export function upsertGuestLayout(view: LayoutView): void {
  const workspace = loadGuestWorkspace()
  saveGuestWorkspace({
    ...workspace,
    layouts: [view, ...workspace.layouts.filter((entry) => entry.id !== view.id)],
  })
}

export function deleteGuestLayout(layoutId: string): void {
  const workspace = loadGuestWorkspace()
  const drawingsByLayout: Record<string, readonly Drawing[]> = { ...workspace.drawingsByLayout }
  Reflect.deleteProperty(drawingsByLayout, layoutId)
  saveGuestWorkspace({
    ...workspace,
    layouts: workspace.layouts.filter((entry) => entry.id !== layoutId),
    drawingsByLayout,
  })
}

export function guestDrawingsFor(layoutId: string): readonly Drawing[] {
  return loadGuestWorkspace().drawingsByLayout[layoutId] ?? []
}

export function setGuestDrawings(layoutId: string, drawings: readonly Drawing[]): void {
  const workspace = loadGuestWorkspace()
  saveGuestWorkspace({
    ...workspace,
    drawingsByLayout: { ...workspace.drawingsByLayout, [layoutId]: drawings },
  })
}

export function upsertGuestScript(view: ScriptView): void {
  const workspace = loadGuestWorkspace()
  saveGuestWorkspace({
    ...workspace,
    scripts: [view, ...workspace.scripts.filter((entry) => entry.id !== view.id)],
  })
}

export function deleteGuestScript(scriptId: string): void {
  const workspace = loadGuestWorkspace()
  saveGuestWorkspace({
    ...workspace,
    scripts: workspace.scripts.filter((entry) => entry.id !== scriptId),
  })
}

export function addGuestWatchlistItem(item: WatchlistItemView): void {
  const workspace = loadGuestWorkspace()
  // One row per symbol identity (symbol + source): a re-add keeps the
  // existing row instead of landing as a duplicate.
  const alreadyThere = workspace.watchlist.some(
    (entry) => entry.symbolId === item.symbolId && entry.source === item.source,
  )
  if (alreadyThere) {
    return
  }
  saveGuestWorkspace({ ...workspace, watchlist: [...workspace.watchlist, item] })
}

export function removeGuestWatchlistItem(itemId: string): void {
  const workspace = loadGuestWorkspace()
  saveGuestWorkspace({
    ...workspace,
    watchlist: workspace.watchlist.filter((entry) => entry.id !== itemId),
  })
}
