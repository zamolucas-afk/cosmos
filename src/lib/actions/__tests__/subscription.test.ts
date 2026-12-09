import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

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

vi.mock('@/lib/auth/auth', () => ({ auth: vi.fn() }))
vi.mock('@/lib/db', () => ({ db: mockDb }))
vi.mock('next/navigation', () => ({
  redirect: vi.fn((path: string) => {
    throw new Error(`NEXT_REDIRECT:${path}`)
  }),
}))
vi.mock('@/lib/payfast', () => ({
  generateSignature: vi.fn(() => 'signature'),
  getPayFastUrl: vi.fn(() => 'https://sandbox.payfast.co.za/eng/process'),
  getPayFastApiUrl: vi.fn(() => 'https://api.payfast.co.za'),
  buildApiHeaders: vi.fn(() => ({ 'merchant-id': 'merchant-1', version: '1' })),
}))

const { initiateSubscription, cancelSubscription } = await import('../subscription')
const { auth } = await import('@/lib/auth/auth')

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
  vi.mocked(auth).mockResolvedValue({ user: { id: 'user-1' } } as never)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('initiateSubscription', () => {
  it('redirects an existing Pro user instead of starting a second subscription', async () => {
    limitResult = [{ name: 'Zama Khumalo', email: 'zama@example.com', plan: 'pro' }]

    await expect(initiateSubscription()).rejects.toThrow('NEXT_REDIRECT:/account')
  })

  it('redirects unauthenticated users to login', async () => {
    vi.mocked(auth).mockResolvedValueOnce(null as never)

    await expect(initiateSubscription()).rejects.toThrow('NEXT_REDIRECT:/login')
  })
})

describe('cancelSubscription', () => {
  it('returns an error when unauthenticated', async () => {
    vi.mocked(auth).mockResolvedValueOnce(null as never)

    await expect(cancelSubscription()).resolves.toEqual({ error: 'Unauthenticated' })
  })

  it('returns an error when there is no active subscription', async () => {
    limitResult = []

    await expect(cancelSubscription()).resolves.toEqual({
      error: 'No active subscription found',
    })
  })

  it('cancels with PayFast using PUT and marks the subscription cancelled', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true })
    vi.stubGlobal('fetch', fetchMock)
    limitResult = [{ id: 'sub-1', payfastToken: 'tok_123', status: 'active' }]

    await expect(cancelSubscription()).resolves.toEqual({})

    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.payfast.co.za/subscriptions/tok_123/cancel',
      expect.objectContaining({ method: 'PUT' })
    )
    expect(mockDb.set).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'cancelled', cancelAtPeriodEnd: true })
    )
  })

  it('does not update the local subscription when PayFast rejects the cancel', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false }))
    limitResult = [{ id: 'sub-1', payfastToken: 'tok_123', status: 'active' }]

    await expect(cancelSubscription()).resolves.toEqual({
      error: 'Failed to cancel with PayFast. Please try again.',
    })
    expect(mockDb.set).not.toHaveBeenCalled()
  })
})
