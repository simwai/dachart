import { Entity, Index, PrimaryGeneratedColumn, Column } from 'typeorm'

// One row per (user, source): the user's own credential for a
// bring-your-own-token datasource, encrypted at rest (see
// credential-cipher.ts). The hint is stored alongside so the settings
// surface can show which token is connected without decrypting --
// and the plaintext is never stored anywhere. Foreign key:
// fk_user_id -> user.id (migration 1799280000000).
@Entity('data_source_credential')
@Index('idx_data_source_credential_fk_user_id', ['userId'])
@Index('idx_data_source_credential_user_source', ['userId', 'source'], { unique: true })
export class DataSourceCredentialEntity {
  @PrimaryGeneratedColumn({ type: 'integer' })
  id!: number

  @Column({ type: 'integer', name: 'fk_user_id' })
  userId!: number

  @Column({ type: 'text', name: 'source' })
  source!: string

  @Column({ type: 'text', name: 'environment' })
  environment!: string

  @Column({ type: 'text', name: 'secret_ciphertext' })
  secretCiphertext!: string

  @Column({ type: 'text', name: 'secret_hint' })
  secretHint!: string

  @Column({ type: 'text', name: 'created_at' })
  createdAt!: string

  @Column({ type: 'text', name: 'updated_at' })
  updatedAt!: string
}
