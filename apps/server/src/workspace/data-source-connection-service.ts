import { inject, injectable } from 'tsyringe'
import { DATABASE, DATA_SOURCE_REGISTRY, JWT_SECRET } from '../composition-tokens.js'
import { err, ok, type Result } from 'super-result'
import type { Repository } from 'typeorm'

import type { DataSourceTestResultView } from '@dachart/shared/data-source-test-result-view.interface.js'
import type { DataSourceView } from '@dachart/shared/data-source-view.interface.js'
import type { CandleSource } from '@dachart/shared/candle-schemas.js'

import { credentialHint, decryptCredential, encryptCredential } from '../data/credential-cipher.js'
import type { DataSourcePlugin } from '../data/data-source-plugin.interface.js'
import type { DataSourceRegistry } from '../data/data-source-registry.js'
import { epochSecondsNow } from '../db/client.js'
import { type Database } from '../db/database.type.js'
import { DataSourceCredentialEntity } from '../db/data-source-credential-entity.js'
import { HttpProblem } from '../http/http-problem.js'

// Per-user connections to bring-your-own-token datasources. The
// service owns the credential lifecycle -- save (encrypt), status
// (masked), disconnect (delete), test (decrypt and probe) -- and the
// one rule that shapes all of it: the stored secret is only ever
// decrypted here, for the probe and for the source's adapter via
// storedCredentialValues; every user-facing read returns the masked
// view.
@injectable()
export class DataSourceConnectionService {
  private readonly _db: Database
  private readonly _registry: DataSourceRegistry
  private readonly _appSecret: string

  constructor(
    @inject(DATABASE) db: Database,
    @inject(DATA_SOURCE_REGISTRY) registry: DataSourceRegistry,
    @inject(JWT_SECRET) appSecret: string,
  ) {
    this._db = db
    this._registry = registry
    this._appSecret = appSecret
  }

  async list(userId: number): Promise<readonly DataSourceView[]> {
    const rows = await this._credentials().find({ where: { userId } })
    const bySource = new Map(rows.map((row) => [row.source, row]))
    return this._registry.plugins().map((plugin) => this._view(plugin, bySource.get(plugin.source)))
  }

  async save(
    userId: number,
    source: CandleSource,
    values: Readonly<Record<string, string>>,
  ): Promise<Result<DataSourceView, HttpProblem>> {
    const plugin = this._credentialPlugin(source)
    if (!plugin.ok) {
      return plugin
    }
    const validated = this._validateValues(plugin.value, values)
    if (!validated.ok) {
      return validated
    }
    const secretField = plugin.value.credential?.fields.find((field) => field.kind === 'secret')
    if (secretField === undefined) {
      return err(
        new HttpProblem(
          500,
          'Source Misconfigured',
          `${plugin.value.displayName} declares no secret field.`,
        ),
      )
    }
    const secret = validated.value[secretField.key] ?? ''
    const environment = validated.value['environment'] ?? ''
    const now = epochSecondsNow()
    const ciphertext = encryptCredential(secret, this._appSecret)
    const hint = credentialHint(secret)
    const existing = await this._credentials().findOne({ where: { userId, source } })
    if (existing) {
      existing.environment = environment
      existing.secretCiphertext = ciphertext
      existing.secretHint = hint
      existing.updatedAt = now
      const row = await this._credentials().save(existing)
      return ok(this._view(plugin.value, row))
    }
    const row = await this._credentials().save({
      userId,
      source,
      environment,
      secretCiphertext: ciphertext,
      secretHint: hint,
      createdAt: now,
      updatedAt: now,
    })
    return ok(this._view(plugin.value, row))
  }

  async disconnect(userId: number, source: CandleSource): Promise<Result<void, HttpProblem>> {
    const plugin = this._credentialPlugin(source)
    if (!plugin.ok) {
      return plugin
    }
    await this._credentials().delete({ userId, source })
    return ok(undefined)
  }

  // A failed probe is an answer, not a request failure: the settings
  // surface shows the message either way, so this returns the view
  // directly instead of a Result.
  async testConnection(
    userId: number,
    source: CandleSource,
  ): Promise<Result<DataSourceTestResultView, HttpProblem>> {
    const plugin = this._credentialPlugin(source)
    if (!plugin.ok) {
      return plugin
    }
    if (plugin.value.testConnection === undefined) {
      return ok({ ok: false, message: `${plugin.value.displayName} offers no connection test.` })
    }
    const values = await this._decryptedValues(userId, source)
    if (values === undefined) {
      return ok({
        ok: false,
        message: `No ${plugin.value.displayName} credential is stored. Save one first.`,
      })
    }
    const probed = await plugin.value.testConnection(values)
    return ok(
      probed.ok
        ? { ok: true, message: probed.value }
        : { ok: false, message: probed.error.message },
    )
  }

  // The one read path a source's adapter may take: the decrypted
  // field values for this user's connection, or undefined when none
  // is stored. Callers are adapters resolving the credential their
  // plugin declared; the values must never reach a response body --
  // every user-facing read goes through the masked view above.
  async storedCredentialValues(
    userId: number,
    source: CandleSource,
  ): Promise<Record<string, string> | undefined> {
    return this._decryptedValues(userId, source)
  }

  private _credentialPlugin(source: CandleSource): Result<DataSourcePlugin, HttpProblem> {
    const plugin = this._registry.pluginFor(source)
    if (plugin === undefined) {
      return err(new HttpProblem(404, 'Unknown Source', `No data source named ${source}.`))
    }
    if (plugin.credential === undefined) {
      return err(
        new HttpProblem(
          400,
          'No Credential Needed',
          `${plugin.displayName} does not take a user credential.`,
        ),
      )
    }
    return ok(plugin)
  }

  private _validateValues(
    plugin: DataSourcePlugin,
    values: Readonly<Record<string, string>>,
  ): Result<Record<string, string>, HttpProblem> {
    const validated: Record<string, string> = {}
    for (const field of plugin.credential?.fields ?? []) {
      const value = values[field.key]
      if (value === undefined || value.length === 0) {
        return err(new HttpProblem(400, 'Missing Field', `${field.label} is required.`))
      }
      if (field.kind === 'select' && !field.options.some((option) => option.id === value)) {
        return err(
          new HttpProblem(
            400,
            'Invalid Field',
            `${field.label} must be one of: ${field.options.map((option) => option.label).join(', ')}.`,
          ),
        )
      }
      validated[field.key] = value
    }
    return ok(validated)
  }

  private async _decryptedValues(
    userId: number,
    source: CandleSource,
  ): Promise<Record<string, string> | undefined> {
    const row = await this._credentials().findOne({ where: { userId, source } })
    if (!row) {
      return undefined
    }
    const decrypted = decryptCredential(row.secretCiphertext, this._appSecret)
    if (!decrypted.ok) {
      return undefined
    }
    const plugin = this._registry.pluginFor(source)
    const secretField = plugin?.credential?.fields.find((field) => field.kind === 'secret')
    if (secretField === undefined) {
      return undefined
    }
    return { [secretField.key]: decrypted.value, environment: row.environment }
  }

  private _view(
    plugin: DataSourcePlugin,
    row: DataSourceCredentialEntity | undefined,
  ): DataSourceView {
    return {
      source: plugin.source,
      displayName: plugin.displayName,
      requiresCredential: plugin.credential !== undefined,
      credentialFields: (plugin.credential?.fields ?? []).map((field) => ({
        key: field.key,
        label: field.label,
        kind: field.kind,
        options: field.options,
      })),
      connected: row !== undefined,
      environment: row?.environment || null,
      credentialHint: row?.secretHint ?? null,
    }
  }

  private _credentials(): Repository<DataSourceCredentialEntity> {
    return this._db.getRepository(DataSourceCredentialEntity)
  }
}
