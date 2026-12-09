import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60)
  const s = seconds % 60
  return `${m}:${s.toString().padStart(2, '0')}`
}

/** Postgres error codes that cannot succeed on retry. */
const NON_RETRYABLE_CODES = new Set([
  '23505', // unique_violation
  '23503', // foreign_key_violation
  '23502', // not_null_violation
  '23514', // check_violation
  '42601', // syntax_error
  '42P01', // undefined_table
  '42703', // undefined_column
])

function isNonRetryable(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false
  const e = err as { code?: unknown; cause?: unknown }
  const code =
    typeof e.code === 'string'
      ? e.code
      : typeof (e.cause as { code?: unknown } | undefined)?.code === 'string'
        ? (e.cause as { code: string }).code
        : undefined
  return !!code && NON_RETRYABLE_CODES.has(code)
}

/** Retry an async function on failure (handles Neon cold-start timeouts).
 *  Adds exponential backoff delay: 1s, 2s, 4s between retries to give Neon time to wake up.
 *  Errors that cannot change (constraint/SQL errors) are thrown immediately. */
export async function withRetry<T>(fn: () => Promise<T>, retries = 3): Promise<T> {
  for (let i = 0; i <= retries; i++) {
    try {
      return await fn()
    } catch (e) {
      if (i === retries || isNonRetryable(e)) throw e
      // Exponential backoff: 1000ms, 2000ms, 4000ms
      await new Promise(r => setTimeout(r, 1000 * Math.pow(2, i)))
    }
  }
  throw new Error('Unreachable')
}
