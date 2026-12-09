import { auth } from '@/lib/auth/auth'
import { redirect } from 'next/navigation'
import { getMonthlyNoteCount } from '@/lib/actions/notes'
import { checkAndExpireTrial } from '@/lib/trial'
import RecordingScreen from '@/components/RecordingScreen'

export default async function RecordPage() {
  const session = await auth()
  if (!session?.user) redirect('/login')

  // Authoritative plan - this also expires stale trials before the limit check.
  const plan = await checkAndExpireTrial(session.user.id)

  if (plan === 'free') {
    const count = await getMonthlyNoteCount(session.user.id)
    if (count >= 3) redirect('/pricing?reason=limit')
  }

  return <RecordingScreen />
}
