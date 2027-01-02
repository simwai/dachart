import { inject, injectable } from 'tsyringe'
import { DATABASE } from '../composition-tokens.js'
import { err, ok, type Result } from 'super-result'

import { type Repository } from 'typeorm'

import { paramSetInputsSchema } from '@dachart/shared/param-set-inputs.js'
import { type ParamSetInputs } from '@dachart/shared/param-set-inputs.type.js'
import { type SaveNamedParamSetRequest } from '@dachart/shared/save-named-param-set-request.js'
import { type SaveParamRunRequest } from '@dachart/shared/save-param-run-request.js'

import { epochSecondsNow } from '../db/client.js'
import { type Database } from '../db/database.type.js'

import { ParamSetEntity } from '../db/param-set-entity.js'

import { HttpProblem } from '../http/http-problem.js'

import { type ParamSetRecord } from './param-set-record.interface.js'
import { type ParamSetRunRecord } from './param-set-run-record.interface.js'

/** How many runs per script the automatic history keeps. Older
 * winners fall out silently: the history is a working stand, not
 * an archive, and 20 covers every realistic "give me that stand
 * back" case without growing per-account storage unboundedly. */
export const PARAM_SET_RUN_RETENTION = 20

const MAX_NAME_LENGTH = 60

const KIND_RUN = 'run'
const KIND_NAMED = 'named'

function decodeInputs(row: ParamSetEntity): ParamSetInputs | undefined {
  try {
    const parsed = paramSetInputsSchema.safeParse(JSON.parse(row.inputs) as unknown)
    return parsed.success ? parsed.data : undefined
  } catch {
    return undefined
  }
}

function toRunRecord(row: ParamSetEntity, inputs: ParamSetInputs): ParamSetRunRecord {
  return {
    id: row.id,
    scriptKey: row.scriptKey,
    scriptTitle: row.scriptTitle,
    runType: row.runType === 'walk-forward' ? 'walk-forward' : 'optimisation',
    symbol: row.symbol,
    timeframe: row.timeframe,
    scoreKind: row.scoreKind === 'calmar' ? 'calmar' : 'stern',
    score: row.score,
    closedTrades: row.closedTrades,
    inputs,
    runAtMs: row.runAtMs,
  }
}

function toNamedRecord(row: ParamSetEntity, inputs: ParamSetInputs): ParamSetRecord {
  return {
    id: row.id,
    scriptKey: row.scriptKey,
    scriptTitle: row.scriptTitle,
    name: row.name ?? '',
    symbol: row.symbol,
    timeframe: row.timeframe,
    scoreKind: row.scoreKind === 'calmar' ? 'calmar' : 'stern',
    score: row.score,
    closedTrades: row.closedTrades,
    inputs,
    runAtMs: row.runAtMs,
  }
}

function validateName(name: string): HttpProblem | undefined {
  if (name.trim().length === 0 || name.length > MAX_NAME_LENGTH) {
    return new HttpProblem(
      400,
      'Invalid Set Name',
      `The set name must be 1 to ${MAX_NAME_LENGTH} characters.`,
    )
  }
  return undefined
}

function notFoundProblem(): HttpProblem {
  return new HttpProblem(404, 'Parameter Set Not Found', 'No parameter set with this id exists.')
}

@injectable()
export class ParamSetService {
  private readonly _db: Database

  constructor(@inject(DATABASE) db: Database) {
    this._db = db
  }

  /**
   * Everything the account holds for one script: the run history
   * (newest run first, at most the retention count) and the named
   * sets (newest first). Rows whose stored inputs no longer decode
   * are skipped, never served broken.
   */
  async listForScript(
    userId: number,
    scriptKey: string,
  ): Promise<{ runs: ParamSetRunRecord[]; sets: ParamSetRecord[] }> {
    const runRows = await this._sets().find({
      where: { userId, scriptKey, kind: KIND_RUN },
      order: { runAtMs: 'DESC', id: 'DESC' },
      take: PARAM_SET_RUN_RETENTION,
    })
    const namedRows = await this._sets().find({
      where: { userId, scriptKey, kind: KIND_NAMED },
      order: { id: 'DESC' },
    })
    const runs: ParamSetRunRecord[] = []
    for (const row of runRows) {
      const inputs = decodeInputs(row)
      if (inputs) {
        runs.push(toRunRecord(row, inputs))
      }
    }
    const sets: ParamSetRecord[] = []
    for (const row of namedRows) {
      const inputs = decodeInputs(row)
      if (inputs) {
        sets.push(toNamedRecord(row, inputs))
      }
    }
    return { runs, sets }
  }

  /**
   * Store a completed run's winner. Idempotent per run: the same
   * runKey uploaded again (a remount re-syncing local results, a
   * second device) returns the stored entry instead of a second
   * history row. After an insert, the history is cut back to the
   * retention count for that script, oldest runs first.
   */
  async recordRun(
    userId: number,
    request: SaveParamRunRequest,
  ): Promise<{ record: ParamSetRunRecord; created: boolean }> {
    const existing = await this._sets().findOne({
      where: { userId, runKey: request.runKey },
    })
    if (existing) {
      const inputs = decodeInputs(existing)
      if (inputs) {
        return { record: toRunRecord(existing, inputs), created: false }
      }
    }
    const now = epochSecondsNow()
    const row = await this._sets().save({
      userId,
      scriptKey: request.scriptKey,
      scriptTitle: request.scriptTitle,
      kind: KIND_RUN,
      name: null,
      runKey: request.runKey,
      runType: request.runType,
      symbol: request.symbol,
      timeframe: request.timeframe,
      scoreKind: request.scoreKind,
      score: request.score,
      closedTrades: request.closedTrades,
      inputs: JSON.stringify(request.inputs),
      runAtMs: request.runAtMs,
      createdAt: now,
      updatedAt: now,
    })
    await this._enforceRetention(userId, request.scriptKey)
    return { record: toRunRecord(row, request.inputs), created: true }
  }

  async createNamed(
    userId: number,
    request: SaveNamedParamSetRequest,
  ): Promise<Result<ParamSetRecord, HttpProblem>> {
    const invalid = validateName(request.name)
    if (invalid) {
      return err(invalid)
    }
    const now = epochSecondsNow()
    const row = await this._sets().save({
      userId,
      scriptKey: request.scriptKey,
      scriptTitle: request.scriptTitle,
      kind: KIND_NAMED,
      name: request.name,
      runKey: null,
      runType: null,
      symbol: request.symbol,
      timeframe: request.timeframe,
      scoreKind: request.scoreKind,
      score: request.score,
      closedTrades: request.closedTrades,
      inputs: JSON.stringify(request.inputs),
      runAtMs: request.runAtMs,
      createdAt: now,
      updatedAt: now,
    })
    return ok(toNamedRecord(row, request.inputs))
  }

  /** Rename a named set. History entries refuse: they are the
   * record of a run, not a user artefact with a name to edit. */
  async rename(
    userId: number,
    setId: number,
    name: string,
  ): Promise<Result<ParamSetRecord, HttpProblem>> {
    const invalid = validateName(name)
    if (invalid) {
      return err(invalid)
    }
    const existing = await this._findOwnedNamed(userId, setId)
    if (!existing) {
      return err(notFoundProblem())
    }
    const row = await this._sets().save({ ...existing, name, updatedAt: epochSecondsNow() })
    const inputs = decodeInputs(row)
    if (!inputs) {
      return err(
        new HttpProblem(
          500,
          'Parameter Set Unreadable',
          'The stored parameter set does not match the contract.',
        ),
      )
    }
    return ok(toNamedRecord(row, inputs))
  }

  /** Delete a named set. History entries refuse for the same
   * reason rename does. */
  async remove(userId: number, setId: number): Promise<Result<void, HttpProblem>> {
    const existing = await this._findOwnedNamed(userId, setId)
    if (!existing) {
      return err(notFoundProblem())
    }
    await this._sets().delete({ id: setId, userId, kind: KIND_NAMED })
    return ok(undefined)
  }

  private async _enforceRetention(userId: number, scriptKey: string): Promise<void> {
    const rows = await this._sets().find({
      where: { userId, scriptKey, kind: KIND_RUN },
      order: { runAtMs: 'DESC', id: 'DESC' },
      select: { id: true },
    })
    for (const stale of rows.slice(PARAM_SET_RUN_RETENTION)) {
      await this._sets().delete({ id: stale.id })
    }
  }

  private async _findOwnedNamed(
    userId: number,
    setId: number,
  ): Promise<ParamSetEntity | undefined> {
    const row = await this._sets().findOne({
      where: { id: setId, userId, kind: KIND_NAMED },
    })
    return row ?? undefined
  }

  private _sets(): Repository<ParamSetEntity> {
    return this._db.getRepository(ParamSetEntity)
  }
}
