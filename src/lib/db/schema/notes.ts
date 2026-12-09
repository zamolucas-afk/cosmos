import { pgTable, uuid, text, integer, timestamp, index, boolean, jsonb } from 'drizzle-orm/pg-core'
import { sql } from 'drizzle-orm'
import { users } from './users'

export const notes = pgTable('notes', {
  id:                 uuid('id').primaryKey().defaultRandom(),
  userId:             uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  title:              text('title').notNull(),
  rawTranscript:      text('raw_transcript').notNull(),
  polishedTranscript: text('polished_transcript').notNull(),
  emoji:              text('emoji').default('📝'),
  summary:            text('summary'),
  actionItems:        jsonb('action_items').default([]),
  keyDecisions:       jsonb('key_decisions').default([]),
  tags:               text('tags').array().default([]),
  duration:           integer('duration').notNull(),
  isFavorite:         boolean('is_favorite').default(false).notNull(),
  viewed:             boolean('viewed').default(false).notNull(),
  shareToken:         text('share_token').unique(),
  updatedAt:          timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  createdAt:          timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => ({
  userIdCreatedAtIdx: index('notes_user_id_created_at_idx').on(table.userId, table.createdAt),
  tagsIdx:            index('notes_tags_idx').using('gin', table.tags),
  // Expression index used by the Ask full-text search. Already present in Neon;
  // declared here so the schema stays the source of truth.
  ftsIdx:             index('notes_fts_idx').using(
    'gin',
    sql`to_tsvector('english', coalesce(${table.title}, '') || ' ' || coalesce(${table.polishedTranscript}, ''))`,
  ),
}))

export type Note = typeof notes.$inferSelect
export type NewNote = typeof notes.$inferInsert

/** The lean shape the home feed renders, without the full transcripts. */
export type NoteFeedItem = Pick<
  Note,
  | 'id'
  | 'title'
  | 'emoji'
  | 'summary'
  | 'duration'
  | 'tags'
  | 'isFavorite'
  | 'viewed'
  | 'createdAt'
  | 'updatedAt'
  | 'actionItems'
  | 'keyDecisions'
> & { excerpt?: string | null }
