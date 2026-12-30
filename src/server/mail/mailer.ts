import { connect as netConnect, type Socket } from "node:net"
import { connect as tlsConnect, type TLSSocket } from "node:tls"

import { err, from, ok, type Result } from "super-result"

import type { ServerConfig, SmtpConfig } from "../config.js"

export interface OutgoingMail {
  readonly to: string
  readonly subject: string
  readonly text: string
}

/**
 * The one mail capability the server needs. Implementations either
 * deliver or fail loudly: a reset flow that believes it sent mail it
 * never sent would lock real users out.
 */
export interface Mailer {
  send(mail: OutgoingMail): Promise<Result<void, Error>>
}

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

const SMTP_TIMEOUT_MS = 15_000

interface SmtpReply {
  readonly code: number
  readonly lines: readonly string[]
}

/** Buffered line reader over a socket: SMTP replies are CRLF lines, and a reply ends when its code is followed by a space. */
class SmtpConnection {
  private _socket: Socket | TLSSocket
  private _buffer = ""
  private _lines: string[] = []
  private _waiters: ((text: string) => void)[] = []

  constructor(socket: Socket | TLSSocket) {
    this._socket = socket
    this._attach()
  }

  private _attach(): void {
    this._socket.setEncoding("utf8")
    this._socket.setTimeout(SMTP_TIMEOUT_MS, () => {
      this._socket.destroy(new Error("SMTP connection timed out"))
    })
    this._socket.on("data", (chunk: string) => {
      this._buffer += chunk
      let index = this._buffer.indexOf("\r\n")
      while (index >= 0) {
        const line = this._buffer.slice(0, index)
        this._buffer = this._buffer.slice(index + 2)
        // A multi-line reply can arrive in one chunk while only one
        // read is pending; lines without a waiter are queued, never
        // dropped, or the rest of the reply would never be seen.
        const waiter = this._waiters.shift()
        if (waiter !== undefined) {
          waiter(line)
        } else {
          this._lines.push(line)
        }
        index = this._buffer.indexOf("\r\n")
      }
    })
  }

  upgradeToTls(host: string): void {
    const secured = tlsConnect({ socket: this._socket, servername: host })
    this._socket = secured
    this._buffer = ""
    this._lines = []
    this._attach()
  }

  async readReply(): Promise<SmtpReply> {
    const lines: string[] = []
    for (;;) {
      const line = await this._readLine()
      lines.push(line)
      const code = Number(line.slice(0, 3))
      // "250-..." continues the reply; "250 ..." ends it.
      if (!Number.isInteger(code) || line.charAt(3) !== "-") {
        return { code, lines }
      }
    }
  }

  async command(command: string, expected: readonly number[]): Promise<Result<SmtpReply, Error>> {
    this._socket.write(`${command}\r\n`)
    const reply = await from(() => this.readReply())
    if (!reply.ok) {
      return reply
    }
    if (!expected.includes(reply.value.code)) {
      return err(new Error(`SMTP command "${command.split(" ")[0]}" answered ${reply.value.code}`))
    }
    return reply
  }

  writeRaw(text: string): void {
    this._socket.write(text)
  }

  close(): void {
    this._socket.destroy()
  }

  private _readLine(): Promise<string> {
    const queued = this._lines.shift()
    if (queued !== undefined) {
      return Promise.resolve(queued)
    }
    const buffered = this._buffer.indexOf("\r\n")
    if (buffered >= 0) {
      const line = this._buffer.slice(0, buffered)
      this._buffer = this._buffer.slice(buffered + 2)
      return Promise.resolve(line)
    }
    return new Promise((resolve, reject) => {
      this._waiters.push(resolve)
      this._socket.once("error", reject)
    })
  }
}

function openSocket(smtp: SmtpConfig): Promise<Result<Socket | TLSSocket, Error>> {
  return from(
    new Promise<Socket | TLSSocket>((resolve, reject) => {
      const socket = smtp.secure
        ? tlsConnect({ host: smtp.host, port: smtp.port, servername: smtp.host })
        : netConnect({ host: smtp.host, port: smtp.port })
      const event = smtp.secure ? "secureConnect" : "connect"
      socket.once(event, () => {
        resolve(socket)
      })
      socket.once("error", reject)
    }),
  )
}

function base64(value: string): string {
  return Buffer.from(value, "utf8").toString("base64")
}

/**
 * The envelope sender for MAIL FROM: the bare address inside the
 * configured From value. The From header may carry a display name
 * ("DaChart <no-reply@…>"), which the envelope must never contain.
 */
export function envelopeAddress(from: string): string {
  const bracketed = /<([^<>]+)>/.exec(from)
  return (bracketed?.[1] ?? from).trim()
}

/**
 * A minimal SMTP client (EHLO, STARTTLS when offered, AUTH PLAIN/LOGIN,
 * one message per connection). It exists so the server needs no mail
 * dependency; anything beyond plain transactional mail belongs in a
 * real library, not here.
 */
export class SmtpMailer implements Mailer {
  private readonly _smtp: SmtpConfig
  private readonly _from: string

  constructor(smtp: SmtpConfig, from: string) {
    this._smtp = smtp
    this._from = from
  }

  async send(mail: OutgoingMail): Promise<Result<void, Error>> {
    return this._deliver(mail)
  }

  private async _deliver(mail: OutgoingMail): Promise<Result<void, Error>> {
    const socket = await openSocket(this._smtp)
    if (!socket.ok) {
      return socket
    }
    const connection = new SmtpConnection(socket.value)
    try {
      const greeting = await from(() => connection.readReply())
      if (!greeting.ok) {
        return greeting
      }
      if (greeting.value.code !== 220) {
        return err(new Error(`SMTP greeting answered ${greeting.value.code}`))
      }
      const firstEhlo = await this._ehlo(connection)
      if (!firstEhlo.ok) {
        return firstEhlo
      }
      let capabilities = firstEhlo.value
      if (!this._smtp.secure && capabilities.some((line) => line.includes("STARTTLS"))) {
        const started = await connection.command("STARTTLS", [220])
        if (!started.ok) {
          return started
        }
        connection.upgradeToTls(this._smtp.host)
        const secondEhlo = await this._ehlo(connection)
        if (!secondEhlo.ok) {
          return secondEhlo
        }
        capabilities = secondEhlo.value
      }
      if (this._smtp.user !== undefined && this._smtp.password !== undefined) {
        const authed = await this._authenticate(connection, capabilities)
        if (!authed.ok) {
          return authed
        }
      }
      const mailFrom = await connection.command(`MAIL FROM:<${envelopeAddress(this._from)}>`, [250])
      if (!mailFrom.ok) {
        return mailFrom
      }
      const rcpt = await connection.command(`RCPT TO:<${mail.to}>`, [250, 251])
      if (!rcpt.ok) {
        return rcpt
      }
      const data = await connection.command("DATA", [354])
      if (!data.ok) {
        return data
      }
      connection.writeRaw(
        `From: ${this._from}\r\nTo: ${mail.to}\r\nSubject: ${mail.subject}\r\n` +
          `Content-Type: text/plain; charset=utf-8\r\n\r\n${mail.text.replace(/\r?\n/g, "\r\n")}\r\n.\r\n`,
      )
      const accepted = await from(() => connection.readReply())
      if (!accepted.ok) {
        return accepted
      }
      if (accepted.value.code !== 250) {
        return err(new Error(`SMTP message answered ${accepted.value.code}`))
      }
      const quit = await connection.command("QUIT", [221])
      if (!quit.ok) {
        return quit
      }
      return ok(undefined)
    } finally {
      connection.close()
    }
  }

  private async _ehlo(connection: SmtpConnection): Promise<Result<readonly string[], Error>> {
    const reply = await connection.command("EHLO dachart.local", [250])
    return reply.ok ? ok(reply.value.lines) : reply
  }

  private async _authenticate(
    connection: SmtpConnection,
    capabilities: readonly string[],
  ): Promise<Result<void, Error>> {
    const user = this._smtp.user ?? ""
    const password = this._smtp.password ?? ""
    const authLine = capabilities.find((line) => line.includes("AUTH")) ?? ""
    if (authLine.includes("PLAIN")) {
      const plain = await connection.command(
        `AUTH PLAIN ${base64(`\0${user}\0${password}`)}`,
        [235],
      )
      return plain.ok ? ok(undefined) : plain
    }
    if (authLine.includes("LOGIN")) {
      const started = await connection.command("AUTH LOGIN", [334])
      if (!started.ok) {
        return started
      }
      const userSent = await connection.command(base64(user), [334])
      if (!userSent.ok) {
        return userSent
      }
      const passwordSent = await connection.command(base64(password), [235])
      return passwordSent.ok ? ok(undefined) : passwordSent
    }
    return err(new Error("SMTP server offers neither AUTH PLAIN nor AUTH LOGIN"))
  }
}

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
