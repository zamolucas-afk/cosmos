import { describe, it, expect } from 'vitest'
import { authConfig } from '../auth.config'

type AuthorizedArgs = {
  auth: { user: { id: string } } | null
  request: { nextUrl: URL }
}

const authorized = authConfig.callbacks?.authorized as unknown as (
  args: AuthorizedArgs
) => boolean

function allowed(pathname: string, loggedIn = false) {
  return authorized({
    auth: loggedIn ? { user: { id: 'user-1' } } : null,
    request: { nextUrl: new URL(`https://cosmos.test${pathname}`) },
  })
}

describe('authConfig.authorized', () => {
  it.each([
    '/login',
    '/register',
    '/pricing',
    '/forgot-password',
    '/reset-password',
    '/share/abc123',
    '/api/auth/session',
    '/api/payfast/notify',
    '/api/keepalive',
    '/api/digest',
  ])('allows public path %s without a session', (pathname) => {
    expect(allowed(pathname)).toBe(true)
  })

  it.each(['/', '/record', '/account', '/settings', '/notes/note-1', '/collections/work'])(
    'blocks protected path %s without a session',
    (pathname) => {
      expect(allowed(pathname)).toBe(false)
    }
  )

  it('allows protected paths with a session', () => {
    expect(allowed('/', true)).toBe(true)
    expect(allowed('/record', true)).toBe(true)
  })
})
