import { describe, it, expect, vi, beforeEach } from 'vitest'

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
vi.mock('@/lib/utils', () => ({ withRetry: (fn: () => unknown) => fn() }))

const { toggleDigest } = await import('../settings')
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

describe('toggleDigest', () => {
  it('rejects unauthenticated callers without touching the database', async () => {
    vi.mocked(auth).mockResolvedValueOnce(null as never)

    await expect(toggleDigest()).resolves.toEqual({ success: false })
    expect(mockDb.select).not.toHaveBeenCalled()
  })

  it('returns failure when the user row is missing', async () => {
    limitResult = []

    await expect(toggleDigest()).resolves.toEqual({ success: false })
    expect(mockDb.update).not.toHaveBeenCalled()
  })

  it('enables the digest when it is currently off', async () => {
    limitResult = [{ digestEnabled: false }]

    await expect(toggleDigest()).resolves.toEqual({ success: true, enabled: true })
    expect(mockDb.set).toHaveBeenCalledWith({ digestEnabled: true })
  })

  it('disables the digest when it is currently on', async () => {
    limitResult = [{ digestEnabled: true }]

    await expect(toggleDigest()).resolves.toEqual({ success: true, enabled: false })
    expect(mockDb.set).toHaveBeenCalledWith({ digestEnabled: false })
  })
})
