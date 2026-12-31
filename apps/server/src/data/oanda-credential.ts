// One user's OANDA connection, decrypted: the personal access token
// and the environment it was created for. The pair travels together
// because a practice token presented to the live host (or the reverse)
// is indistinguishable from a revoked one -- OANDA answers both with
// the same rejection -- so the environment is part of the credential,
// never a separate guess at the call site.
export interface OandaCredential {
  readonly token: string
  readonly environment: string
}
