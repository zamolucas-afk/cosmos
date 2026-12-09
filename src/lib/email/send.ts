import { Resend } from 'resend'

// Lazy-init to avoid crashing at build time when RESEND_API_KEY is not set
let _resend: Resend | null = null
function getResend(): Resend {
  if (!_resend) {
    const key = process.env.RESEND_API_KEY
    if (!key) throw new Error('RESEND_API_KEY is not configured')
    _resend = new Resend(key)
  }
  return _resend
}

export async function sendEmail(params: {
  to: string
  subject: string
  html: string
}): Promise<void> {
  // Set EMAIL_FROM to an address on a verified Resend domain in production,
  // e.g. "Cosmos <noreply@cosmosapp.co.za>". The resend.dev fallback only
  // delivers to the Resend account owner, so password resets and digests to
  // other users will fail until a domain is verified.
  const from = process.env.EMAIL_FROM ?? 'Cosmos <onboarding@resend.dev>'
  await getResend().emails.send({
    from,
    to: params.to,
    subject: params.subject,
    html: params.html,
  })
}

/** @deprecated Use sendEmail instead */
export const sendDigestEmail = sendEmail
