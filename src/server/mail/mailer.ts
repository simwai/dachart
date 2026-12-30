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

  async command(command: string, expected: readonly number[]): Promise<SmtpReply> {
    this._socket.write(`${command}\r\n`)
    const reply = await this.readReply()
    if (!expected.includes(reply.code)) {
      throw new Error(`SMTP command "${command.split(" ")[0]}" answered ${reply.code}`)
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

function openSocket(smtp: SmtpConfig): Promise<Socket | TLSSocket> {
  return new Promise((resolve, reject) => {
    const socket = smtp.secure
      ? tlsConnect({ host: smtp.host, port: smtp.port, servername: smtp.host })
      : netConnect({ host: smtp.host, port: smtp.port })
    const event = smtp.secure ? "secureConnect" : "connect"
    socket.once(event, () => {
      resolve(socket)
    })
    socket.once("error", reject)
  })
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
    const attempted = await from(() => this._deliver(mail))
    return attempted.ok ? ok(undefined) : err(attempted.error)
  }

  private async _deliver(mail: OutgoingMail): Promise<void> {
    const connection = new SmtpConnection(await openSocket(this._smtp))
    try {
      const greeting = await connection.readReply()
      if (greeting.code !== 220) {
        throw new Error(`SMTP greeting answered ${greeting.code}`)
      }
      let capabilities = await this._ehlo(connection)
      if (!this._smtp.secure && capabilities.some((line) => line.includes("STARTTLS"))) {
        await connection.command("STARTTLS", [220])
        connection.upgradeToTls(this._smtp.host)
        capabilities = await this._ehlo(connection)
      }
      if (this._smtp.user !== undefined && this._smtp.password !== undefined) {
        await this._authenticate(connection, capabilities)
      }
      await connection.command(`MAIL FROM:<${envelopeAddress(this._from)}>`, [250])
      await connection.command(`RCPT TO:<${mail.to}>`, [250, 251])
      await connection.command("DATA", [354])
      connection.writeRaw(
        `From: ${this._from}\r\nTo: ${mail.to}\r\nSubject: ${mail.subject}\r\n` +
          `Content-Type: text/plain; charset=utf-8\r\n\r\n${mail.text.replace(/\r?\n/g, "\r\n")}\r\n.\r\n`,
      )
      const accepted = await connection.readReply()
      if (accepted.code !== 250) {
        throw new Error(`SMTP message answered ${accepted.code}`)
      }
      await connection.command("QUIT", [221])
    } finally {
      connection.close()
    }
  }

  private async _ehlo(connection: SmtpConnection): Promise<readonly string[]> {
    const reply = await connection.command("EHLO dachart.local", [250])
    return reply.lines
  }

  private async _authenticate(
    connection: SmtpConnection,
    capabilities: readonly string[],
  ): Promise<void> {
    const user = this._smtp.user ?? ""
    const password = this._smtp.password ?? ""
    const authLine = capabilities.find((line) => line.includes("AUTH")) ?? ""
    if (authLine.includes("PLAIN")) {
      await connection.command(`AUTH PLAIN ${base64(`\0${user}\0${password}`)}`, [235])
      return
    }
    if (authLine.includes("LOGIN")) {
      await connection.command("AUTH LOGIN", [334])
      await connection.command(base64(user), [334])
      await connection.command(base64(password), [235])
      return
    }
    throw new Error("SMTP server offers neither AUTH PLAIN nor AUTH LOGIN")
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
