// Data source connections: the list carries masked views only -- the
// token a user saves is sent once, on the save request, and never
// comes back to the client (see data-source-view.ts on the server
// contract). The store therefore keeps no credential state beyond
// the form the user is currently typing into, which the section
// component owns.
import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { z } from 'zod'

import { dataSourceTestResultViewSchema, dataSourceViewSchema } from '@dachart/shared/results.js'
import type { DataSourceTestResultView } from '@dachart/shared/data-source-test-result-view.interface.js'
import type { DataSourceView } from '@dachart/shared/data-source-view.interface.js'
import { deleteJson, getJson, postJson, putJson } from '../api/http-client'

const dataSourceListSchema = z.array(dataSourceViewSchema)

export const useDataSourceStore = defineStore('dataSources', () => {
  const _sources = ref<readonly DataSourceView[]>([])
  const _error = ref<string | undefined>(undefined)
  const _testResult = ref<DataSourceTestResultView | undefined>(undefined)

  const sources = computed(() => _sources.value)
  const error = computed(() => _error.value)
  const testResult = computed(() => _testResult.value)

  async function load(token: string): Promise<void> {
    const result = await getJson('/data-sources', dataSourceListSchema, token)
    if (!result.ok) {
      _error.value = result.error.message
      return
    }
    _error.value = undefined
    _sources.value = result.value
  }

  async function save(
    token: string,
    source: string,
    values: Readonly<Record<string, string>>,
  ): Promise<boolean> {
    const result = await putJson(
      `/data-sources/${source}/credential`,
      { values },
      dataSourceViewSchema,
      token,
    )
    if (!result.ok) {
      _error.value = result.error.message
      return false
    }
    _error.value = undefined
    _sources.value = _sources.value.map((entry) => (entry.source === source ? result.value : entry))
    return true
  }

  async function disconnect(token: string, source: string): Promise<void> {
    const result = await deleteJson(`/data-sources/${source}/credential`, token)
    if (!result.ok) {
      _error.value = result.error.message
      return
    }
    _error.value = undefined
    _testResult.value = undefined
    _sources.value = _sources.value.map((entry) =>
      entry.source === source
        ? { ...entry, connected: false, environment: null, credentialHint: null }
        : entry,
    )
  }

  async function testConnection(token: string, source: string): Promise<void> {
    const result = await postJson(
      `/data-sources/${source}/test`,
      {},
      dataSourceTestResultViewSchema,
      token,
    )
    if (!result.ok) {
      _error.value = result.error.message
      return
    }
    _error.value = undefined
    _testResult.value = result.value
  }

  return { sources, error, testResult, load, save, disconnect, testConnection }
})
