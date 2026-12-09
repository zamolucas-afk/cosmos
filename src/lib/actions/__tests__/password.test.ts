import { describe, it, expect, vi, beforeEach } from 'vitest'
import { hashResetToken } from '@/lib/reset-token'

let limitResult: unknown[] = []
let whereResult: unknown[] = []

const mockDb = {
  select: vi.fn().mockReturnThis(),
  from: vi.fn().mockReturnThis(),
  where: vi.fn().mockReturnThis(),
  limit: vi.fn().mockImplementation(() => Promise.resolve(limitResult)),
  update: vi.fn().mockReturnThis(),
  set: vi.fn().mockReturnThis(),
  then: vi.fn().mockImplementation((resolve: (v: unknown) => void) => resolve(whereResult)),
}

vi.mock('@/lib/db', () => ({ db: mockDb }))
vi.mock('bcryptjs', () => ({ default: { hash: vi.fn().mockResolvedValue('hashed-password') } }))
vi.mock('@/lib/email/send', () => ({ sendEmail: vi.fn().mockResolvedValue(undefined) }))
vi.mock('@/lib/utils', () => ({ withRetry: (fn: () => unknown) => fn() }))

const { forgotPasswordAction, resetPasswordAction } = await import('../password')
const { sendEmail } = await import('@/lib/email/send')

function form(values: Record<string, string>) {
  const data = new FormData()
  for (const [key, value] of Object.entries(values)) data.set(key, value)
  return data
}

beforeEach(() => {
  vi.clearAllMocks()
  limitResult = []
  whereResult = []
  mockDb.select.mockReturnThis()
  mockDb.from.mockReturnThis()
  mockDb.where.mockReturnThis()
  mockDb.limit.mockImplementation(() => Promise.resolve(limitResult))
  mockDb.update.mockReturnThis()
  mockDb.set.mockReturnThis()
  mockDb.then.mockImplementation((resolve: (v: unknown) => void) => resolve(whereResult))
})

describe('forgotPasswordAction', () => {
  it('rejects an invalid email without touching the database', async () => {
    const result = await forgotPasswordAction(undefined, form({ email: 'not-an-email' }))
    expect(result).toEqual({ error: 'Please enter a valid email address' })
    expect(mockDb.select).not.toHaveBeenCalled()
  })

  it('returns a generic success for an unknown email and sends nothing', async () => {
    limitResult = []
    const result = await forgotPasswordAction(undefined, form({ email: 'nobody@example.com' }))
    expect(result).toEqual({
      success: 'If an account with that email exists, we sent a password reset link.',
    })
    expect(sendEmail).not.toHaveBeenCalled()
  })

  it('stores only a hash of the token and emails the raw token', async () => {
    limitResult = [{ id: 'user-1', resetTokenExpiresAt: null }]

    const result = await forgotPasswordAction(undefined, form({ email: 'zama@example.com' }))
    expect(result).toEqual({
      success: 'If an account with that email exists, we sent a password reset link.',
    })

    expect(sendEmail).toHaveBeenCalledTimes(1)
    const html = vi.mocked(sendEmail).mock.calls[0][0].html
    const rawToken = html.match(/reset-password\?token=([a-f0-9]{64})/)?.[1]
    expect(rawToken).toBeTruthy()

    expect(mockDb.set).toHaveBeenCalledWith(
      expect.objectContaining({ resetToken: hashResetToken(rawToken!) })
    )
    expect(mockDb.set).not.toHaveBeenCalledWith(
      expect.objectContaining({ resetToken: rawToken })
    )
  })

  it('throttles a second request while the token is still fresh', async () => {
    limitResult = [{ id: 'user-1', resetTokenExpiresAt: new Date(Date.now() + 59 * 60 * 1000) }]

    const result = await forgotPasswordAction(undefined, form({ email: 'zama@example.com' }))
    expect(result).toEqual({
      success: 'If an account with that email exists, we sent a password reset link.',
    })
    expect(mockDb.update).not.toHaveBeenCalled()
    expect(sendEmail).not.toHaveBeenCalled()
  })
})

describe('resetPasswordAction', () => {
  it('rejects a short password', async () => {
    const result = await resetPasswordAction(undefined, form({ token: 'abc', password: 'short' }))
    expect(result).toEqual({ error: 'Password must be at least 8 characters' })
  })

  it('rejects an unknown or expired token', async () => {
    limitResult = []
    const result = await resetPasswordAction(
      undefined,
      form({ token: 'abc', password: 'long-enough-password' })
    )
    expect(result).toEqual({
      error: 'This reset link is invalid or has expired. Please request a new one.',
    })
  })

  it('hashes the new password and clears the reset token', async () => {
    limitResult = [{ id: 'user-1' }]

    const result = await resetPasswordAction(
      undefined,
      form({ token: 'abc', password: 'long-enough-password' })
    )
    expect(result).toEqual({ success: 'Password reset successfully. You can now sign in.' })
    expect(mockDb.set).toHaveBeenCalledWith({
      passwordHash: 'hashed-password',
      resetToken: null,
      resetTokenExpiresAt: null,
    })
  })
})
