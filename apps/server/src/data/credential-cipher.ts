import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto'

import { err, from, ok, type Result } from 'super-result'

// Encryption for user-supplied datasource credentials. These secrets
// cannot be hashed the way server-issued tokens are: the server must
// present the original token to the upstream feed, so it is encrypted
// at rest instead, with a key derived from the app secret. The stored
// form is versioned ('v1.') so the scheme can rotate without a flag
// day, and GCM's auth tag makes a tampered row a decryption error
// rather than a wrong-token call upstream.
const FORMAT_PREFIX = 'v1.'
const IV_BYTES = 12
const TAG_BYTES = 16

function keyFromSecret(appSecret: string): Buffer {
  return createHash('sha256').update(`dachart:data-source-credential:${appSecret}`, 'utf8').digest()
}

export function encryptCredential(plaintext: string, appSecret: string): string {
  const iv = randomBytes(IV_BYTES)
  const cipher = createCipheriv('aes-256-gcm', keyFromSecret(appSecret), iv)
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()])
  const tag = cipher.getAuthTag()
  return FORMAT_PREFIX + Buffer.concat([iv, tag, ciphertext]).toString('base64')
}

export function decryptCredential(stored: string, appSecret: string): Result<string, Error> {
  if (!stored.startsWith(FORMAT_PREFIX)) {
    return err(new Error('stored credential has an unknown format'))
  }
  const decoded = from(() => Buffer.from(stored.slice(FORMAT_PREFIX.length), 'base64'))
  if (!decoded.ok) {
    return decoded
  }
  const bytes = decoded.value
  if (bytes.length <= IV_BYTES + TAG_BYTES) {
    return err(new Error('stored credential is truncated'))
  }
  const iv = bytes.subarray(0, IV_BYTES)
  const tag = bytes.subarray(IV_BYTES, IV_BYTES + TAG_BYTES)
  const ciphertext = bytes.subarray(IV_BYTES + TAG_BYTES)
  const deciphered = from(() => {
    const decipher = createDecipheriv('aes-256-gcm', keyFromSecret(appSecret), iv)
    decipher.setAuthTag(tag)
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8')
  })
  return deciphered.ok ? ok(deciphered.value) : deciphered
}

// The only trace of a credential a response may carry: enough for the
// user to recognise which token they connected, never enough to use.
export function credentialHint(secret: string): string {
  return `····${secret.slice(-4)}`
}
