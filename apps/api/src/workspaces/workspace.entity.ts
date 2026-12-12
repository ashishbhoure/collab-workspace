import { Column, CreateDateColumn, Entity, PrimaryColumn, PrimaryGeneratedColumn } from 'typeorm';

export type Role = 'owner' | 'editor' | 'viewer';

@Entity('workspaces')
export class Workspace {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column()
  name!: string;

  @Column('uuid')
  ownerId!: string;

  @CreateDateColumn()
  createdAt!: Date;
}

@Entity('workspace_members')
export class WorkspaceMember {
  @PrimaryColumn('uuid')
  workspaceId!: string;

  @PrimaryColumn('uuid')
  userId!: string;

  @Column({ type: 'varchar' })
  role!: Role;
}
