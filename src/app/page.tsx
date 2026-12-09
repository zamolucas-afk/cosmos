// src/app/page.tsx — Server Component
import { auth } from '@/lib/auth/auth'
import { redirect } from 'next/navigation'
import { db } from '@/lib/db'
import { notes } from '@/lib/db/schema'
import type { NoteFeedItem } from '@/lib/db/schema'
import { eq, desc, sql } from 'drizzle-orm'
import { withRetry } from '@/lib/utils'
import Navbar from '@/components/Navbar'
import NotesFeed from '@/components/NotesFeed'

export default async function HomePage() {
  const session = await auth()
  if (!session?.user) redirect('/login')

  // Select only what the feed renders. Full transcripts stay on the detail page,
  // so moving raw/polished text over the wire was pure waste.
  const userNotes: NoteFeedItem[] = await withRetry(() =>
    db.select({
      id: notes.id,
      title: notes.title,
      emoji: notes.emoji,
      summary: notes.summary,
      duration: notes.duration,
      tags: notes.tags,
      isFavorite: notes.isFavorite,
      viewed: notes.viewed,
      createdAt: notes.createdAt,
      updatedAt: notes.updatedAt,
      actionItems: notes.actionItems,
      keyDecisions: notes.keyDecisions,
      excerpt: sql<string | null>`coalesce(${notes.summary}, left(${notes.polishedTranscript}, 160))`.as('excerpt'),
    })
      .from(notes)
      .where(eq(notes.userId, session.user.id))
      .orderBy(desc(notes.createdAt))
  )

  // Aggregate tags into collections
  const tagCounts = new Map<string, number>()
  for (const note of userNotes) {
    for (const tag of (note.tags ?? [])) {
      tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1)
    }
  }
  const collections = Array.from(tagCounts.entries())
    .map(([tag, count]) => ({ tag, noteCount: count }))
    .sort((a, b) => b.noteCount - a.noteCount)

  // Navbar is a Server Component — render it here, NOT inside NotesFeed (client component)
  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <NotesFeed notes={userNotes} collections={collections} />
      <div className="h-20" /> {/* spacer for fixed CTA */}
    </div>
  )
}
