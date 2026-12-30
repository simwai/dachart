import { connect as netConnect, type Socket } from "node:net"

import { connect as tlsConnect, type TLSSocket } from "node:tls"

import { err, from, ok, type Result } from "super-result"

import { type ServerConfig } from "../server-config.js"

import { SmtpMailer } from "./smtp-mailer.js"

import { LogMailer } from "./log-mailer.js"

import { type OutgoingMail } from "./outgoing-mail.js"

/**
 * SMTP when a host and a sender address are configured, the log mailer
 * otherwise. A half-configured SMTP (host without sender) stays on the
 * log mailer rather than sending from an invented address.
 */
export function createMailer(config: ServerConfig): Mailer {
  if (config.smtp !== undefined && config.mailFrom !== undefined && config.mailFrom !== "") {
    return new SmtpMailer(config.smtp, config.mailFrom)
  }
  return new LogMailer()
}

/**
 * The one mail capability the server needs. Implementations either
 * deliver or fail loudly: a reset flow that believes it sent mail it
 * never sent would lock real users out.
 */
export interface Mailer {
  send(mail: OutgoingMail): Promise<Result<void, Error>>
}
