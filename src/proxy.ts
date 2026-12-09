import NextAuth from 'next-auth'
import { authConfig } from '@/lib/auth/auth.config'

const { auth } = NextAuth(authConfig)

export function proxy(...args: Parameters<typeof auth>) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (auth as any)(...args)
}

export const config = {
  // Exclude static and PWA assets so unauthenticated requests to the manifest,
  // service worker, and icons are not redirected to the login page.
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|manifest.json|sw.js|offline.html|icons/|.*\\.(?:png|jpg|jpeg|gif|svg|webp|ico|txt|xml|webmanifest|html)$).*)',
  ],
}
