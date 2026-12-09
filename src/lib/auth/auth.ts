import NextAuth, { type NextAuthConfig } from 'next-auth'
import Credentials from 'next-auth/providers/credentials'
import { DrizzleAdapter } from '@auth/drizzle-adapter'
import { db } from '@/lib/db'
import { users } from '@/lib/db/schema'
import { eq } from 'drizzle-orm'
import bcrypt from 'bcryptjs'
import { withRetry } from '@/lib/utils'
import { authConfig } from './auth.config'

const MAX_FAILED_ATTEMPTS = 5
const LOCKOUT_MS = 15 * 60 * 1000

export const { auth, handlers, signIn, signOut } = NextAuth({
  ...authConfig,
  adapter: DrizzleAdapter(db) as NextAuthConfig['adapter'],
  providers: [
    Credentials({
      async authorize(credentials) {
        const { email, password } = credentials as { email: string; password: string }
        if (!email || !password) return null
        try {
          const [user] = await withRetry(() =>
            db.select().from(users).where(eq(users.email, email)).limit(1)
          )
          if (!user || !user.passwordHash) return null

          // Reject while a brute-force lockout is active. The caller only ever
          // sees the generic "Invalid email or password" message.
          if (user.lockedUntil && user.lockedUntil > new Date()) return null

          const valid = await bcrypt.compare(password, user.passwordHash)
          if (!valid) {
            const attempts = (user.failedLoginAttempts ?? 0) + 1
            const lock = attempts >= MAX_FAILED_ATTEMPTS
            await withRetry(() =>
              db.update(users).set({
                failedLoginAttempts: lock ? 0 : attempts,
                lockedUntil: lock ? new Date(Date.now() + LOCKOUT_MS) : null,
              }).where(eq(users.id, user.id))
            ).catch(err => console.error('[authorize] Failed to record attempt:', err))
            return null
          }

          // Successful login - clear any counter or stale lock.
          if ((user.failedLoginAttempts ?? 0) > 0 || user.lockedUntil) {
            await withRetry(() =>
              db.update(users).set({ failedLoginAttempts: 0, lockedUntil: null }).where(eq(users.id, user.id))
            ).catch(err => console.error('[authorize] Failed to clear attempts:', err))
          }

          return {
            id: user.id,
            name: user.name,
            email: user.email,
            plan: user.plan as 'free' | 'trial' | 'pro',
            trialEndsAt: user.trialEndsAt,
          }
        } catch (err) {
          console.error('[authorize] DB query failed:', err)
          return null
        }
      },
    }),
  ],
})
