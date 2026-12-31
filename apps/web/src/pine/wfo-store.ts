import { from } from 'super-result'

import { wfoRunRecordSchema } from '@dachart/shared/wfo.js'
import { type WfoRunRecord } from '@dachart/shared/wfo-run-record.js'

/**
 * Walk-forward results live in IndexedDB on this device, keyed by
 * config hash, and are never uploaded: the layout carries the config
 * and the headline summary, the fold record stays where it was
 * computed. The newest 20 results are kept; anything older is
 * evicted, and an unreadable record is dropped rather than served.
 */
const DB_NAME = 'dachart-wfo'
const STORE_NAME = 'results'
const MAX_STORED_RESULTS = 20

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1)
    request.onupgradeneeded = () => {
      request.result.createObjectStore(STORE_NAME, { keyPath: 'configHash' })
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('IndexedDB open failed.'))
  })
}

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed.'))
  })
}

export async function saveWfoResult(record: WfoRunRecord): Promise<void> {
  const attempt = await from(async () => {
    const db = await openDb()
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite')
      const store = tx.objectStore(STORE_NAME)
      await requestToPromise(store.put(record))
      const all = await requestToPromise(store.getAll())
      const sorted = all
        .map((entry) => {
          const parsed = wfoRunRecordSchema.safeParse(entry)
          return parsed.success ? parsed.data : undefined
        })
        .filter((entry) => entry !== undefined)
        .sort((a, b) => b.createdAtMs - a.createdAtMs)
      for (const stale of sorted.slice(MAX_STORED_RESULTS)) {
        await requestToPromise(store.delete(stale.configHash))
      }
    } finally {
      db.close()
    }
  })
  if (!attempt.ok) {
    // Storage is a convenience, never a precondition: a full or
    // blocked database must not fail a completed run.
    return
  }
}

export async function loadWfoResult(configHash: string): Promise<WfoRunRecord | undefined> {
  const attempt = await from(async () => {
    const db = await openDb()
    try {
      const raw = await requestToPromise(
        db.transaction(STORE_NAME).objectStore(STORE_NAME).get(configHash),
      )
      if (raw === undefined) {
        return undefined
      }
      const parsed = wfoRunRecordSchema.safeParse(raw)
      // The schema is the guard for this cast: a record that parses
      // is the record type, anything else is dropped.
      return parsed.success ? (parsed.data as WfoRunRecord) : undefined
    } finally {
      db.close()
    }
  })
  return attempt.ok ? attempt.value : undefined
}

export async function listWfoResults(): Promise<readonly WfoRunRecord[]> {
  const attempt = await from(async () => {
    const db = await openDb()
    try {
      const all = await requestToPromise(
        db.transaction(STORE_NAME).objectStore(STORE_NAME).getAll(),
      )
      return all
        .map((entry) => {
          const parsed = wfoRunRecordSchema.safeParse(entry)
          return parsed.success ? (parsed.data as WfoRunRecord) : undefined
        })
        .filter((entry) => entry !== undefined)
        .sort((a, b) => b.createdAtMs - a.createdAtMs)
    } finally {
      db.close()
    }
  })
  return attempt.ok ? attempt.value : []
}

export async function deleteWfoResult(configHash: string): Promise<void> {
  const attempt = await from(async () => {
    const db = await openDb()
    try {
      await requestToPromise(
        db.transaction(STORE_NAME, 'readwrite').objectStore(STORE_NAME).delete(configHash),
      )
    } finally {
      db.close()
    }
  })
  if (!attempt.ok) {
    return
  }
}
