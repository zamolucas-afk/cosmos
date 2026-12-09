import crypto from 'crypto'

/**
 * Hash a password-reset token before storing it. Reset tokens are 256-bit
 * random values, so a fast SHA-256 digest is enough to make a stolen database
 * row useless; bcrypt is not needed for high-entropy tokens.
 */
export function hashResetToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex')
}
