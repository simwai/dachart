import { type Result } from 'super-result'

import { type OutgoingMail } from './outgoing-mail.interface.js'

/**
 * The one mail capability the server needs. Implementations either
 * deliver or fail loudly: a reset flow that believes it sent mail it
 * never sent would lock real users out.
 */
export interface Mailer {
  send(mail: OutgoingMail): Promise<Result<void, Error>>
}
