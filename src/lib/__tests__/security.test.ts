import { describe, it, expect } from 'vitest'
import { createHash } from 'crypto'
import { hashResetToken } from '../reset-token'
import { buildApiHeaders } from '../payfast'

describe('hashResetToken', () => {
  it('returns a stable SHA-256 hex digest that differs from the token', () => {
    const token = 'abc123'
    const hash = hashResetToken(token)
    expect(hash).toMatch(/^[a-f0-9]{64}$/)
    expect(hash).toBe(createHash('sha256').update(token).digest('hex'))
    expect(hash).not.toBe(token)
  })
})

describe('buildApiHeaders', () => {
  it('signs merchant-id, passphrase, timestamp, and version alphabetically', () => {
    process.env.PAYFAST_MERCHANT_ID = '10000100'
    process.env.PAYFAST_PASSPHRASE = 'testpass'

    const headers = buildApiHeaders()

    expect(headers['merchant-id']).toBe('10000100')
    expect(headers.version).toBe('v1')
    expect(headers.timestamp).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/)
    expect(headers.signature).toMatch(/^[a-f0-9]{32}$/)

    // Values in the signature are URL-encoded, so the timestamp's colons
    // become %3A while the header keeps the raw value.
    const signedTimestamp = encodeURIComponent(headers.timestamp)
    const expected = createHash('md5')
      .update(`merchant-id=10000100&passphrase=testpass&timestamp=${signedTimestamp}&version=v1`)
      .digest('hex')
    expect(headers.signature).toBe(expected)
  })
})
