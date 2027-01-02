import { defineStore } from 'pinia'
import { ref } from 'vue'

import { type SaveNamedParamSetRequest } from '@dachart/shared/save-named-param-set-request.js'
import { type SaveParamRunRequest } from '@dachart/shared/save-param-run-request.js'

import { paramSetsClient } from '../api/param-sets-client.js'
import { type AppliedParamSet } from '../pine/applied-param-set.interface.js'

import { useAuthStore } from './auth-store.js'
import { type ScriptParamSets } from './script-param-sets.interface.js'

/** The client mirror of the server's per-script run retention. */
const RUN_HISTORY_LIMIT = 20

/**
 * The account's parameter sets, loaded per script on demand and
 * kept in step with every write the client makes, plus which set
 * currently stands on each script instance (the origin label and
 * the modified hint read that). Guests hold nothing: the history
 * lives on the account, so a signed-out session never asks.
 */
export const useParamSetsStore = defineStore('param-sets', () => {
  const auth = useAuthStore()
  const _byScript = ref<Readonly<Record<string, ScriptParamSets>>>({})
  const _applied = ref<Readonly<Record<string, AppliedParamSet>>>({})

  function forScript(scriptKey: string): ScriptParamSets | undefined {
    return _byScript.value[scriptKey]
  }

  function appliedFor(instanceKey: string): AppliedParamSet | undefined {
    return _applied.value[instanceKey]
  }

  function markApplied(instanceKey: string, applied: AppliedParamSet): void {
    _applied.value = { ..._applied.value, [instanceKey]: applied }
  }

  function clearApplied(instanceKey: string): void {
    if (_applied.value[instanceKey] === undefined) {
      return
    }
    const next = { ..._applied.value }
    Reflect.deleteProperty(next, instanceKey)
    _applied.value = next
  }

  /** Load one script's history once per session; a later call
   * after the first answer is a no-op, so opening the settings
   * sheet repeatedly costs no requests. */
  async function load(scriptKey: string): Promise<void> {
    if (!auth.isAuthenticated || auth.accessToken === undefined) {
      return
    }
    if (_byScript.value[scriptKey] !== undefined) {
      return
    }
    const result = await paramSetsClient.list(auth.accessToken, scriptKey)
    if (!result.ok) {
      return
    }
    _byScript.value = {
      ..._byScript.value,
      [scriptKey]: { runs: result.value.runs, sets: result.value.sets },
    }
  }

  /** Sync one finished run's winner up. The server is
   * idempotent per run, so a re-sync after a remount is harmless;
   * the local mirror merges by entry id either way. */
  async function recordRun(request: SaveParamRunRequest): Promise<void> {
    if (!auth.isAuthenticated || auth.accessToken === undefined) {
      return
    }
    const result = await paramSetsClient.recordRun(auth.accessToken, request)
    if (!result.ok) {
      return
    }
    const current = _byScript.value[request.scriptKey]
    if (current === undefined) {
      return
    }
    const merged = [
      result.value,
      ...current.runs.filter((run) => run.id !== result.value.id),
    ].slice(0, RUN_HISTORY_LIMIT)
    _byScript.value = {
      ..._byScript.value,
      [request.scriptKey]: { runs: merged, sets: current.sets },
    }
  }

  async function saveNamed(request: SaveNamedParamSetRequest): Promise<boolean> {
    if (!auth.isAuthenticated || auth.accessToken === undefined) {
      return false
    }
    const result = await paramSetsClient.createNamed(auth.accessToken, request)
    if (!result.ok) {
      return false
    }
    const current = _byScript.value[request.scriptKey]
    if (current !== undefined) {
      _byScript.value = {
        ..._byScript.value,
        [request.scriptKey]: { runs: current.runs, sets: [result.value, ...current.sets] },
      }
    }
    return true
  }

  async function renameSet(scriptKey: string, setId: string, name: string): Promise<boolean> {
    if (!auth.isAuthenticated || auth.accessToken === undefined) {
      return false
    }
    const result = await paramSetsClient.rename(auth.accessToken, setId, { name })
    if (!result.ok) {
      return false
    }
    const current = _byScript.value[scriptKey]
    if (current !== undefined) {
      _byScript.value = {
        ..._byScript.value,
        [scriptKey]: {
          runs: current.runs,
          sets: current.sets.map((set) => (set.id === setId ? result.value : set)),
        },
      }
    }
    return true
  }

  async function deleteSet(scriptKey: string, setId: string): Promise<boolean> {
    if (!auth.isAuthenticated || auth.accessToken === undefined) {
      return false
    }
    const result = await paramSetsClient.remove(auth.accessToken, setId)
    if (!result.ok) {
      return false
    }
    const current = _byScript.value[scriptKey]
    if (current !== undefined) {
      _byScript.value = {
        ..._byScript.value,
        [scriptKey]: {
          runs: current.runs,
          sets: current.sets.filter((set) => set.id !== setId),
        },
      }
    }
    // A deleted set can no longer be the stand on any instance.
    for (const [key, applied] of Object.entries(_applied.value)) {
      if (applied.kind === 'named' && applied.entryId === setId) {
        clearApplied(key)
      }
    }
    return true
  }

  return {
    forScript,
    appliedFor,
    markApplied,
    clearApplied,
    load,
    recordRun,
    saveNamed,
    renameSet,
    deleteSet,
  }
})
