import type { NextAuthConfig } from 'next-auth'

export const authConfig: NextAuthConfig = {
  pages: { signIn: '/login' },
  session: { strategy: 'jwt' },
  callbacks: {
    authorized({ auth, request: { nextUrl } }) {
      const isLoggedIn = !!auth?.user
      const isPublic = ['/login', '/register', '/pricing', '/forgot-password', '/reset-password'].some(p =>
        nextUrl.pathname.startsWith(p)
      ) || nextUrl.pathname.startsWith('/api/auth')
        || nextUrl.pathname.startsWith('/api/payfast')
        || nextUrl.pathname.startsWith('/api/keepalive')
        || nextUrl.pathname.startsWith('/api/digest')
        || nextUrl.pathname.startsWith('/share')
      if (isPublic) return true
      return isLoggedIn
    },
    jwt({ token, user }) {
      if (user) {
        token.id = user.id
        token.plan = (user as { plan?: string }).plan ?? 'free'
        token.trialEndsAt = (user as { trialEndsAt?: Date | null }).trialEndsAt?.toISOString() ?? null
      }
      return token
    },
    session({ session, token }) {
      session.user.id = token.id as string
      session.user.plan = (token.plan as 'free' | 'trial' | 'pro') ?? 'free'
      ;(session.user as { trialEndsAt: string | null }).trialEndsAt = (token.trialEndsAt as string) ?? null
      return session
    },
  },
  providers: [],
}
