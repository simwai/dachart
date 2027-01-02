export interface CallerIdentity {
  readonly userId: number
  /** True when the caller authenticated with an MCP API token, not a session. */
  readonly viaApiToken: boolean
}
