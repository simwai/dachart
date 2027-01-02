import { type ApiTokenView } from './api-token-view.interface.js'

/** The plaintext token exists exactly once: in this creation response. */
export interface CreateApiTokenResponse extends ApiTokenView {
  readonly token: string
}
