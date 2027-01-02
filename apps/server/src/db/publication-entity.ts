import { Entity, Index, PrimaryGeneratedColumn, Column } from 'typeorm'

/**
 * A public, open-source publication of one of the author's scripts.
 * The publication stores its own source snapshot: what the community
 * reads and runs is what was published, even after the author's
 * private script moves on (the spec's stored-versus-derived call —
 * publish-time attributes belong to the publication, not the script).
 * Foreign keys: fk_user_id -> user.id, fk_script_id -> script.id
 * (constraints created by migration 1799280000000).
 */
@Entity('publication')
@Index('idx_publication_fk_user_id', ['userId'])
@Index('idx_publication_fk_script_id', ['scriptId'], { unique: true })
export class PublicationEntity {
  @PrimaryGeneratedColumn({ type: 'integer' })
  id!: number

  @Column({ type: 'integer', name: 'fk_user_id' })
  userId!: number

  @Column({ type: 'integer', name: 'fk_script_id' })
  scriptId!: number

  @Column({ type: 'text', name: 'title' })
  title!: string

  @Column({ type: 'text', name: 'description' })
  description!: string

  @Column({ type: 'text', name: 'kind', nullable: true })
  kind!: string | null

  @Column({ type: 'text', name: 'source' })
  source!: string

  /** Comma-joined symbol ids the author tagged; a tag list, not a
   * relation — the follow feed matches on membership. */
  @Column({ type: 'text', name: 'symbols' })
  symbols!: string

  @Column({ type: 'text', name: 'licence_note' })
  licenceNote!: string

  @Column({ type: 'text', name: 'original_author', nullable: true })
  originalAuthor!: string | null

  /** The Editors' Picks curation flag: set by the operator (seed or
   * admin path), never by the author. */
  @Column({ type: 'integer', name: 'editors_pick' })
  editorsPick!: number

  /** Moderation state: 1 once an admin has hidden the publication;
   * hidden publications leave every public surface but stay stored,
   * so a hide is auditable and reversible by the operator. */
  @Column({ type: 'integer', name: 'hidden' })
  hidden!: number

  /** Public page views of the script page. Unlike boosts and
   * comments this count is stored, not derived — a view is an event
   * with no row of its own, so the counter is the record. Only the
   * public detail read increments it, and never for the author. */
  @Column({ type: 'integer', name: 'views', default: 0 })
  views!: number

  @Column({ type: 'text', name: 'published_at' })
  publishedAt!: string

  @Column({ type: 'text', name: 'updated_at' })
  updatedAt!: string
}
