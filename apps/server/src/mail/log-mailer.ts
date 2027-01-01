import { type Mailer } from './mailer.interface.js'
import { type OutgoingMail } from './outgoing-mail.interface.js'
import { type Result, ok } from 'super-result'

import { logger } from '../logger.js'

/**
 * The default until SMTP is configured: the message is written to the
 * server log and nowhere else. It makes the reset flow fully usable in
 * development and honest in production -- the log line is visibly not
 * a delivery.
 */
export class LogMailer implements Mailer {
  async send(mail: OutgoingMail): Promise<Result<void, Error>> {
    logger.info(
      `dachart mail (not delivered, no SMTP configured) to=${mail.to} subject="${mail.subject}"\n${mail.text}`,
    )
    return ok(undefined)
  }
}
