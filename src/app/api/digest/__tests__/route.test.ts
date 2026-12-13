import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

let whereResult: unknown[] = []

const mockDb = {
  select: vi.fn().mockReturnThis(),
  from: vi.fn().mockReturnThis(),
  where: vi.fn().mockReturnThis(),
  update: vi.fn().mockReturnThis(),
  set: vi.fn().mockReturnThis(),
  then: vi.fn().mockImplementation((resolve: (v: unknown) => void) => resolve(whereResult)),
}

vi.mock('@/lib/db', () => ({ db: mockDb }))
vi.mock('@/lib/utils', () => ({ withRetry: (fn: () => unknown) => fn() }))
vi.mock('@/lib/email/digest-ai', () => ({ generateWeeklyDigest: vi.fn() }))
vi.mock('@/lib/email/digest-template', () => ({ buildDigestHtml: vi.fn(() => '<html></html>') }))
vi.mock('@/lib/email/send', () => ({ sendDigestEmail: vi.fn().mockResolvedValue(undefined) }))

const { POST } = await import('../route')
const { sendDigestEmail } = await import('@/lib/email/send')

const url = 'https://cosmos.test/api/digest'

function request(headers: Record<string, string> = {}) {
  return new Request(url, { method: 'POST', headers })
}

beforeEach(() => {
  vi.clearAllMocks()
  whereResult = []
  mockDb.select.mockReturnThis()
  mockDb.from.mockReturnThis()
  mockDb.where.mockReturnThis()
  mockDb.update.mockReturnThis()
  mockDb.set.mockReturnThis()
  mockDb.then.mockImplementation((resolve: (v: unknown) => void) => resolve(whereResult))
  process.env.CRON_SECRET = 'test-secret'
})

afterEach(() => {
  delete process.env.CRON_SECRET
})

describe('POST /api/digest', () => {
  it('returns 401 without an Authorization header', async () => {
    const res = await POST(request())
    expect(res.status).toBe(401)
    await expect(res.json()).resolves.toEqual({ error: 'Unauthorized' })
    expect(mockDb.select).not.toHaveBeenCalled()
  })

  it('returns 401 with the wrong bearer token', async () => {
    const res = await POST(request({ authorization: 'Bearer wrong-secret' }))
    expect(res.status).toBe(401)
  })

  it('returns 503 when CRON_SECRET is not configured', async () => {
    delete process.env.CRON_SECRET
    const res = await POST(request({ authorization: 'Bearer undefined' }))
    expect(res.status).toBe(503)
    await expect(res.json()).resolves.toEqual({ error: 'Digest is not configured' })
    expect(mockDb.select).not.toHaveBeenCalled()
  })

  it('returns zero counts when no users have the digest enabled', async () => {
    whereResult = []
    const res = await POST(request({ authorization: 'Bearer test-secret' }))
    expect(res.status).toBe(200)
    await expect(res.json()).resolves.toEqual({
      sent: 0,
      skipped: 0,
      errors: 0,
      errorDetails: [],
    })
    expect(sendDigestEmail).not.toHaveBeenCalled()
  })
})
