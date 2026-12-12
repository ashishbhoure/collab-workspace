import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

@Entity('documents')
export class Document {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column('uuid')
  workspaceId!: string;

  @Column()
  title!: string;

  /** Plain-text projection of the Yjs document, kept for reads/search. Written by the collab service. */
  @Column({ type: 'text', default: '' })
  content!: string;

  /** Source of truth: the Yjs document state (binary). Not loaded unless explicitly selected. */
  @Column({ type: 'bytea', nullable: true, select: false })
  state!: Buffer | null;

  @Column('uuid')
  createdBy!: string;

  @CreateDateColumn()
  createdAt!: Date;

  @UpdateDateColumn()
  updatedAt!: Date;
}

@Entity('document_versions')
export class DocumentVersion {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column('uuid')
  documentId!: string;

  @Column()
  label!: string;

  @Column({ type: 'text' })
  content!: string;

  @Column({ type: 'bytea', select: false })
  state!: Buffer;

  @Column('uuid')
  createdBy!: string;

  @CreateDateColumn()
  createdAt!: Date;
}
