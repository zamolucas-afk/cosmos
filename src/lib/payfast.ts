import { createHash } from 'crypto'

export function generateSignature(
  params: Record<string, string>,
  passphrase: string
): string {
  const sorted = Object.keys(params)
    .sort()
    .filter(k => params[k] !== '' && params[k] !== undefined)
    .map(k => `${k}=${encodeURIComponent(params[k]).replace(/%20/g, '+')}`)
    .join('&')

  const str = passphrase ? `${sorted}&passphrase=${encodeURIComponent(passphrase).replace(/%20/g, '+')}` : sorted
  return createHash('md5').update(str).digest('hex')
}

export function getPayFastUrl(): string {
  return process.env.PAYFAST_SANDBOX === 'true'
    ? 'https://sandbox.payfast.co.za/eng/process'
    : 'https://www.payfast.co.za/eng/process'
}

export function getPayFastApiUrl(): string {
  return process.env.PAYFAST_SANDBOX === 'true'
    ? 'https://api.sandbox.payfast.co.za'
    : 'https://api.payfast.co.za'
}

export function verifyItnSignature(
  params: Record<string, string>,
  passphrase: string
): boolean {
  const { signature, ...rest } = params
  const expected = generateSignature(rest, passphrase)
  return expected === signature
}

function encodeApiValue(value: string): string {
  return encodeURIComponent(value).replace(/%20/g, '+')
}

export function buildApiHeaders(): Record<string, string> {
  const merchantId = process.env.PAYFAST_MERCHANT_ID!
  const passphrase = process.env.PAYFAST_PASSPHRASE!
  const version = 'v1'
  // Recompute per request, and use this exact timestamp in the signature.
  const timestamp = new Date().toISOString().slice(0, 19)

  // PayFast API signature: every request variable (headers, body, query) plus
  // the passphrase, sorted alphabetically. The URL path is not signed.
  // See developers.payfast.co.za/api.
  const params: Record<string, string> = { 'merchant-id': merchantId, passphrase, timestamp, version }
  const signature = createHash('md5')
    .update(Object.keys(params).sort().map(k => `${k}=${encodeApiValue(params[k])}`).join('&'))
    .digest('hex')

  return {
    'merchant-id': merchantId,
    version,
    timestamp,
    signature,
    'Content-Type': 'application/json',
  }
}

/** Confirm an ITN by posting it back to PayFast, which replies "VALID". */
export async function verifyItnPostback(rawBody: string): Promise<boolean> {
  const url = process.env.PAYFAST_SANDBOX === 'true'
    ? 'https://sandbox.payfast.co.za/eng/query/validate'
    : 'https://www.payfast.co.za/eng/query/validate'
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: rawBody,
      cache: 'no-store',
    })
    if (!res.ok) return false
    return (await res.text()).trim() === 'VALID'
  } catch {
    return false
  }
}
