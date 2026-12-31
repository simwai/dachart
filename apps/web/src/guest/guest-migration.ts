// One-time import of the guest workspace into a fresh account. It
// runs when the chart mounts with a session while local guest work
// exists, and it is resumable: every finished item is recorded in a
// progress entry before the next one starts, so a failed import
// continues where it stopped on the next sign-in instead of creating
// duplicates. Only when everything is across are the local copies
// cleared -- until then the browser stays the source of truth.
import { from } from "super-result"
import { z } from "zod"

import {
  drawingsResponseSchema,
  layoutViewSchema,
  scriptViewSchema,
  watchlistItemViewSchema,
  watchlistResponseSchema,
  type SaveScriptRequest,
} from "@dachart/shared/api-types.js"
import { type SaveDrawingsRequest } from "@dachart/shared/save-drawings-request.js"
import { type SaveLayoutRequest } from "@dachart/shared/save-layout-request.js"
import type { LayoutState } from "@dachart/shared/layout.js"
import { getJson, postJson, putJson } from "../api/http-client"
import { clearGuestWorkspace, guestWorkspaceHasWork, loadGuestWorkspace } from "./guest-workspace"

export interface GuestImportProgress {
  readonly scriptIds: Readonly<Record<string, string>>
  readonly layoutIds: Readonly<Record<string, string>>
  readonly drawingsLayoutIds: readonly string[]
  readonly watchlistImported: boolean
}

const PROGRESS_KEY = "dachart.guest.import.v1"

const progressSchema = z.object({
  scriptIds: z.record(z.string(), z.string()).catch({}),
  layoutIds: z.record(z.string(), z.string()).catch({}),
  drawingsLayoutIds: z.array(z.string()).catch([]),
  watchlistImported: z.boolean().catch(false),
})

function emptyProgress(): GuestImportProgress {
  return { scriptIds: {}, layoutIds: {}, drawingsLayoutIds: [], watchlistImported: false }
}

export function parseGuestImportProgress(raw: string | null): GuestImportProgress {
  if (raw === null) {
    return emptyProgress()
  }
  const parsed = from((): unknown => JSON.parse(raw))
  if (!parsed.ok) {
    return emptyProgress()
  }
  const result = progressSchema.safeParse(parsed.value)
  return result.success ? result.data : emptyProgress()
}

function loadProgress(): GuestImportProgress {
  const stored = from(() => window.localStorage.getItem(PROGRESS_KEY))
  return parseGuestImportProgress(stored.ok ? stored.value : null)
}

function saveProgress(progress: GuestImportProgress): void {
  void from(() => {
    window.localStorage.setItem(PROGRESS_KEY, JSON.stringify(progress))
  })
}

function clearProgress(): void {
  void from(() => {
    window.localStorage.removeItem(PROGRESS_KEY)
  })
}

/**
 * Point a layout's study entries at the imported scripts: a study
 * keeps its script id across the move, and the account's copy of the
 * script has a new id, so without the rewrite the layout would
 * reference a script that does not exist in the account.
 */
export function remapLayoutScriptIds(
  state: LayoutState,
  scriptIds: Readonly<Record<string, string>>,
): LayoutState {
  const remap = (scriptId: string | undefined): string | undefined =>
    scriptId !== undefined ? (scriptIds[scriptId] ?? scriptId) : undefined
  return {
    panes: state.panes.map((pane) => ({
      ...pane,
      ...(pane.study ? { study: { ...pane.study, scriptId: remap(pane.study.scriptId) } } : {}),
      ...(pane.studies
        ? {
            studies: pane.studies.map((study) => ({
              ...study,
              scriptId: remap(study.scriptId),
            })),
          }
        : {}),
    })),
  }
}

/**
 * Import whatever guest work exists. Returns true when nothing is
 * left to import (including "there never was any"), false when a step
 * failed and a later sign-in should resume.
 */
export async function importGuestWorkspace(token: string): Promise<boolean> {
  const workspace = loadGuestWorkspace()
  if (!guestWorkspaceHasWork(workspace)) {
    return true
  }
  let progress = loadProgress()

  // Scripts first: layouts reference them, so their id map must be
  // complete before the first layout goes up.
  const scriptIds: Record<string, string> = { ...progress.scriptIds }
  for (const script of workspace.scripts) {
    if (scriptIds[script.id] !== undefined) {
      continue
    }
    const body: SaveScriptRequest = { name: script.name, source: script.source }
    const result = await postJson("/api/v1/scripts", body, scriptViewSchema, token)
    if (!result.ok) {
      return false
    }
    scriptIds[script.id] = result.value.id
    progress = { ...progress, scriptIds }
    saveProgress(progress)
  }

  const layoutIds: Record<string, string> = { ...progress.layoutIds }
  const drawingsDone = new Set(progress.drawingsLayoutIds)
  for (const layout of workspace.layouts) {
    let serverId = layoutIds[layout.id]
    if (serverId === undefined) {
      const body: SaveLayoutRequest = {
        name: layout.name,
        state: remapLayoutScriptIds(layout.state, scriptIds),
      }
      const result = await postJson("/api/v1/layouts", body, layoutViewSchema, token)
      if (!result.ok) {
        return false
      }
      serverId = result.value.id
      layoutIds[layout.id] = serverId
      progress = { ...progress, layoutIds }
      saveProgress(progress)
    }
    const drawings = workspace.drawingsByLayout[layout.id] ?? []
    if (drawings.length > 0 && !drawingsDone.has(layout.id)) {
      const body: SaveDrawingsRequest = { drawings }
      const result = await putJson(
        `/api/v1/layouts/${serverId}/drawings`,
        body,
        drawingsResponseSchema,
        token,
      )
      if (!result.ok) {
        return false
      }
      drawingsDone.add(layout.id)
      progress = { ...progress, drawingsLayoutIds: [...drawingsDone] }
      saveProgress(progress)
    }
  }

  if (!progress.watchlistImported) {
    const existing = await getJson("/api/v1/watchlist", watchlistResponseSchema, token)
    if (!existing.ok) {
      return false
    }
    const present = new Set(existing.value.data.map((entry) => `${entry.source}|${entry.symbolId}`))
    for (const item of workspace.watchlist) {
      if (present.has(`${item.source}|${item.symbolId}`)) {
        continue
      }
      const result = await postJson(
        "/api/v1/watchlist",
        { symbolId: item.symbolId, source: item.source },
        watchlistItemViewSchema,
        token,
      )
      if (!result.ok) {
        return false
      }
      present.add(`${item.source}|${item.symbolId}`)
    }
    progress = { ...progress, watchlistImported: true }
    saveProgress(progress)
  }

  clearGuestWorkspace()
  clearProgress()
  return true
}
