import { type ServerConfig } from '../server-config.interface.js'

import { SmtpMailer } from './smtp-mailer.js'

import { LogMailer } from './log-mailer.js'

import { type Mailer } from './mailer.interface.js'

/**
 * SMTP when a host and a sender address are configured, the log mailer
 * otherwise. A half-configured SMTP (host without sender) stays on the
 * log mailer rather than sending from an invented address.
 */
export function createMailer(config: ServerConfig): Mailer {
  if (config.smtp !== undefined && config.mailFrom !== undefined && config.mailFrom !== '') {
    return new SmtpMailer(config.smtp, config.mailFrom)
  }
  return new LogMailer()
}
