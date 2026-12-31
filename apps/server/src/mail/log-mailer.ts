import { type Mailer } from "./mailer.js"
import { type OutgoingMail } from "./outgoing-mail.js"
import { type Result, ok } from "super-result"

/**
 * The default until SMTP is configured: the message is written to the
 * server log and nowhere else. It makes the reset flow fully usable in
 * development and honest in production -- the log line is visibly not
 * a delivery.
 */
export class LogMailer implements Mailer {
  async send(mail: OutgoingMail): Promise<Result<void, Error>> {
    process.stderr.write(
      `dachart mail (not delivered, no SMTP configured) to=${mail.to} subject="${mail.subject}"\n${mail.text}\n`,
    )
    return ok(undefined)
  }
}
