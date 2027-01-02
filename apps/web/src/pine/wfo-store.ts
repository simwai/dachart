import { err, from, ok, type Result } from 'super-result'

import {
  fromStoredScoredCandidate,
  toStoredScoredCandidate,
  wfoJobProgressSchema,
  wfoJobRecordSchema,
  wfoRunRecordSchema,
} from '@dachart/shared/wfo.js'
import { type WfoJobProgress } from '@dachart/shared/wfo-job-progress.interface.js'
import { type WfoJobRecord } from '@dachart/shared/wfo-job-record.interface.js'
import { type WfoRunRecord } from '@dachart/shared/wfo-run-record.interface.js'

import { type WfoJobEntry } from './wfo-job-entry.interface.js'

/**
 * Walk-forward results live in IndexedDB on this device, keyed by
 * config hash, and are never uploaded: the layout carries the config
 * and the headline summary, the fold record stays where it was
 * computed. The newest 20 results are kept; anything older is
 * evicted, and an unreadable record is dropped rather than served.
 *
 * Jobs live beside the results (version 2 stores): a job record is
 * written when a run starts, its progress sidecar after every
 * checkpoint, and both are deleted when the run completes into a
 * result. The newest 5 jobs are kept; a job is this device's
 * memory of work in flight, not an archive.
 */
const DB_NAME = 'dachart-wfo'
const STORE_NAME = 'results'
const JOBS_STORE_NAME = 'jobs'
const JOB_PROGRESS_STORE_NAME = 'jobProgress'
const MAX_STORED_RESULTS = 20
const MAX_STORED_JOBS = 5

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 2)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'configHash' })
      }
      if (!db.objectStoreNames.contains(JOBS_STORE_NAME)) {
        db.createObjectStore(JOBS_STORE_NAME, { keyPath: 'jobId' })
      }
      if (!db.objectStoreNames.contains(JOB_PROGRESS_STORE_NAME)) {
        db.createObjectStore(JOB_PROGRESS_STORE_NAME, { keyPath: 'jobId' })
      }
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

// ---------------------------------------------------------------------------
// Jobs: the durable record of a run in flight

const _jobChangeListeners = new Set<() => void>()

/** Be told whenever a job write lands in this page: a job saved,
 * a progress sidecar rewritten, a job deleted. The store is the
 * one writer every surface shares, so its writes are the moment
 * a job list another surface is already showing can go stale —
 * subscribers re-read instead of every writer having to remember
 * to refresh every reader. (A second job started on another
 * strategy never appeared in the overview the first panel was
 * showing: the list was a mount-time snapshot, Simon 2027-01-02.)
 * Returns the unsubscribe. */
export function onWfoJobsChanged(listener: () => void): () => void {
  _jobChangeListeners.add(listener)
  return () => {
    _jobChangeListeners.delete(listener)
  }
}

function notifyWfoJobsChanged(): void {
  for (const listener of [..._jobChangeListeners]) {
    listener()
  }
}

/** Why a job write was refused: another job is already active
 * for the same script instance, or the write itself failed (a
 * record structured storage cannot clone, a full quota) — the
 * caller decides what each refusal means for the run. */
export type WfoJobConflict =
  | { readonly kind: 'instance-busy'; readonly activeJobId: string }
  | { readonly kind: 'storage-failed' }

/**
 * The one-active-job rule, as a pure check the store runs on every
 * job write: a job is active while it is running or paused (a
 * cancelled job is a wind-down, not a competitor), and two active
 * jobs for one script instance must never coexist — a finished
 * job's result is applied to that instance's settings, so two
 * active jobs would race on the same settings. Returns the
 * conflicting job's id, or undefined when the write is admissible.
 * A job never conflicts with itself (status updates re-save it).
 */
export function activeJobConflict(
  jobs: readonly WfoJobRecord[],
  candidate: WfoJobRecord,
): string | undefined {
  if (candidate.status === 'cancelled') {
    return undefined
  }
  for (const job of jobs) {
    if (job.jobId === candidate.jobId || job.status === 'cancelled') {
      continue
    }
    if (job.context.instanceKey === candidate.context.instanceKey) {
      return job.jobId
    }
  }
  return undefined
}

function parseJob(raw: unknown): WfoJobRecord | undefined {
  const parsed = wfoJobRecordSchema.safeParse(raw)
  return parsed.success ? (parsed.data as WfoJobRecord) : undefined
}

function parseJobProgress(raw: unknown): WfoJobProgress | undefined {
  const parsed = wfoJobProgressSchema.safeParse(raw)
  if (!parsed.success) {
    return undefined
  }
  const data = parsed.data
  // The schema is the guard for this cast, as with run records;
  // the one translation storage imposes (an unscored candidate's
  // score is null there, undefined here) is mapped back explicitly.
  return {
    ...data,
    checkpoint: {
      ...data.checkpoint,
      currentFoldScored: data.checkpoint.currentFoldScored.map(fromStoredScoredCandidate),
    },
  } as WfoJobProgress
}

export async function saveWfoJob(job: WfoJobRecord): Promise<Result<void, WfoJobConflict>> {
  let conflict: WfoJobConflict | undefined
  const attempt = await from(async () => {
    const db = await openDb()
    try {
      const tx = db.transaction(JOBS_STORE_NAME, 'readwrite')
      const store = tx.objectStore(JOBS_STORE_NAME)
      const all = await requestToPromise(store.getAll())
      const existing = all.map((entry) => parseJob(entry)).filter((entry) => entry !== undefined)
      const conflictId = activeJobConflict(existing, job)
      if (conflictId !== undefined) {
        conflict = { kind: 'instance-busy', activeJobId: conflictId }
        return
      }
      await requestToPromise(store.put(job))
      const sorted = [...existing.filter((entry) => entry.jobId !== job.jobId), job].sort(
        (a, b) => b.createdAtMs - a.createdAtMs,
      )
      for (const stale of sorted.slice(MAX_STORED_JOBS)) {
        await requestToPromise(store.delete(stale.jobId))
        await requestToPromise(
          db
            .transaction(JOB_PROGRESS_STORE_NAME, 'readwrite')
            .objectStore(JOB_PROGRESS_STORE_NAME)
            .delete(stale.jobId),
        )
      }
    } finally {
      db.close()
    }
  })
  if (conflict !== undefined) {
    return err(conflict)
  }
  // A refused write (conflict) changed nothing and stays silent;
  // an attempted one is announced even when storage failed, so a
  // subscriber's re-read is never skipped for a write that raced
  // it — the re-read is idempotent and simply finds what landed.
  notifyWfoJobsChanged()
  if (!attempt.ok) {
    return err({ kind: 'storage-failed' })
  }
  return ok(undefined)
}

export async function loadWfoJob(jobId: string): Promise<WfoJobRecord | undefined> {
  const attempt = await from(async () => {
    const db = await openDb()
    try {
      const raw = await requestToPromise(
        db.transaction(JOBS_STORE_NAME).objectStore(JOBS_STORE_NAME).get(jobId),
      )
      return raw === undefined ? undefined : parseJob(raw)
    } finally {
      db.close()
    }
  })
  return attempt.ok ? attempt.value : undefined
}

export async function saveWfoJobProgress(progress: WfoJobProgress): Promise<void> {
  const attempt = await from(async () => {
    const db = await openDb()
    try {
      // An unscored candidate's score is undefined in memory and
      // null in storage; the mapper is the one translation point.
      const stored = {
        ...progress,
        checkpoint: {
          ...progress.checkpoint,
          currentFoldScored: progress.checkpoint.currentFoldScored.map(toStoredScoredCandidate),
        },
      }
      await requestToPromise(
        db
          .transaction(JOB_PROGRESS_STORE_NAME, 'readwrite')
          .objectStore(JOB_PROGRESS_STORE_NAME)
          .put(stored),
      )
    } finally {
      db.close()
    }
  })
  if (!attempt.ok) {
    return
  }
  notifyWfoJobsChanged()
}

export async function loadWfoJobProgress(jobId: string): Promise<WfoJobProgress | undefined> {
  const attempt = await from(async () => {
    const db = await openDb()
    try {
      const raw = await requestToPromise(
        db.transaction(JOB_PROGRESS_STORE_NAME).objectStore(JOB_PROGRESS_STORE_NAME).get(jobId),
      )
      return raw === undefined ? undefined : parseJobProgress(raw)
    } finally {
      db.close()
    }
  })
  return attempt.ok ? attempt.value : undefined
}

export async function listWfoJobs(): Promise<readonly WfoJobEntry[]> {
  const attempt = await from(async () => {
    const db = await openDb()
    try {
      const rawJobs = await requestToPromise(
        db.transaction(JOBS_STORE_NAME).objectStore(JOBS_STORE_NAME).getAll(),
      )
      const rawProgress = await requestToPromise(
        db.transaction(JOB_PROGRESS_STORE_NAME).objectStore(JOB_PROGRESS_STORE_NAME).getAll(),
      )
      const progressById = new Map<string, WfoJobProgress>()
      for (const raw of rawProgress) {
        const parsed = parseJobProgress(raw)
        if (parsed !== undefined) {
          progressById.set(parsed.jobId, parsed)
        }
      }
      return rawJobs
        .map((entry) => parseJob(entry))
        .filter((entry) => entry !== undefined)
        .sort((a, b) => b.createdAtMs - a.createdAtMs)
        .map((job) => ({ job, progress: progressById.get(job.jobId) }))
    } finally {
      db.close()
    }
  })
  return attempt.ok ? attempt.value : []
}

/** Whether a job is still mid-run in the durable store: status
 * 'running' — executing in some panel, or detached (its panel
 * unmounted mid-run) and waiting for the resume on the next
 * mount. A paused job is at rest and a cancelled one is a
 * wind-down; neither is a run in progress. A store that cannot
 * be read answers false: this check guards a courtesy (the
 * guest save prompt's timing), never a run. */
export async function hasRunningWfoJob(): Promise<boolean> {
  const jobs = await listWfoJobs()
  return jobs.some((entry) => entry.job.status === 'running')
}

export async function deleteWfoJob(jobId: string): Promise<void> {
  await from(async () => {
    const db = await openDb()
    try {
      await requestToPromise(
        db.transaction(JOBS_STORE_NAME, 'readwrite').objectStore(JOBS_STORE_NAME).delete(jobId),
      )
      await requestToPromise(
        db
          .transaction(JOB_PROGRESS_STORE_NAME, 'readwrite')
          .objectStore(JOB_PROGRESS_STORE_NAME)
          .delete(jobId),
      )
    } finally {
      db.close()
    }
  })
  // Announced on the attempt, like a job save: a failed delete
  // changed nothing, and a subscriber's re-read simply finds the
  // job still there — but a landed delete must never leave a
  // mounted overview showing a job that no longer exists.
  notifyWfoJobsChanged()
}
