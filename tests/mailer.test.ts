// The envelope sender derivation: the configured From value may carry
// a display name, but MAIL FROM must contain the bare address only.
// Plus a wire-level regression test: a multi-line EHLO reply delivered
// in a single chunk must not stall the client (lines that arrive while
// only one read is pending are queued, not dropped).

import { createServer, type Socket } from 'node:net'

import { describe, expect, it } from 'vitest'

import { envelopeAddress } from '../apps/server/src/mail/smtp-mailer.js'
import { SmtpMailer } from '../apps/server/src/mail/smtp-mailer.js'

describe('envelopeAddress', () => {
  it('extracts the address from a display-name From', () => {
    expect(envelopeAddress('DaChart <no-reply@investomatico.com>')).toBe(
      'no-reply@investomatico.com',
    )
  })

  it('passes a bare address through unchanged', () => {
    expect(envelopeAddress('no-reply@investomatico.com')).toBe('no-reply@investomatico.com')
  })

  it('trims surrounding whitespace on a bare address', () => {
    expect(envelopeAddress('  no-reply@investomatico.com ')).toBe('no-reply@investomatico.com')
  })
})

describe('SmtpMailer against a fake server', () => {
  it('delivers a message whose EHLO reply is one multi-line chunk', async () => {
    const seen: string[] = []
    const server = createServer((socket: Socket) => {
      socket.setEncoding('utf8')
      let buffer = ''
      let inData = false
      socket.write('220 fake ready\r\n')
      socket.on('data', (chunk: string) => {
        buffer += chunk
        if (inData) {
          if (buffer.includes('\r\n.\r\n')) {
            inData = false
            seen.push('DATA-END')
            socket.write('250 accepted\r\n')
          }
          return
        }
        let index = buffer.indexOf('\r\n')
        while (index >= 0) {
          const line = buffer.slice(0, index)
          buffer = buffer.slice(index + 2)
          seen.push(line)
          if (line.startsWith('EHLO')) {
            // The whole multi-line reply in a single write: the case
            // that used to drop every line after the first.
            socket.write('250-fake greets\r\n250-8BITMIME\r\n250 OK\r\n')
          } else if (line.startsWith('MAIL FROM')) {
            socket.write('250 ok\r\n')
          } else if (line.startsWith('RCPT TO')) {
            socket.write('250 ok\r\n')
          } else if (line === 'DATA') {
            inData = true
            socket.write('354 go ahead\r\n')
          } else if (line === 'QUIT') {
            socket.write('221 bye\r\n')
          }
          index = buffer.indexOf('\r\n')
        }
      })
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    const address = server.address()
    if (address === null || typeof address === 'string') {
      throw new Error('fake server has no port')
    }
    try {
      const mailer = new SmtpMailer(
        {
          host: '127.0.0.1',
          port: address.port,
          user: undefined,
          password: undefined,
          secure: false,
        },
        'DaChart <no-reply@investomatico.com>',
      )
      const sent = await mailer.send({
        to: 'someone@example.com',
        subject: 'Reset',
        text: 'body',
      })
      expect(sent.ok).toBe(true)
      expect(seen).toContain('MAIL FROM:<no-reply@investomatico.com>')
      expect(seen).toContain('RCPT TO:<someone@example.com>')
      expect(seen).toContain('DATA-END')
    } finally {
      server.close()
    }
  })
})
