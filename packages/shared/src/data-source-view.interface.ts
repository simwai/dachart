import type { DataSourceCredentialFieldView } from './data-source-credential-field-view.interface.js'

// What the client may know about a data source connection: the
// source's identity, the credential shape it asks for, and whether the
// signed-in user has connected it. The credential itself is never part
// of this view -- after save the server returns only a masked hint, so
// a leaked response or a screenshot can never hand out a usable token.
export interface DataSourceView {
  readonly source: string
  readonly displayName: string
  readonly requiresCredential: boolean
  readonly credentialFields: readonly DataSourceCredentialFieldView[]
  readonly connected: boolean
  readonly environment: string | null
  readonly credentialHint: string | null
}
