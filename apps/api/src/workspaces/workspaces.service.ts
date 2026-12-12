import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { User } from '../users/user.entity';
import { Role, Workspace, WorkspaceMember } from './workspace.entity';

@Injectable()
export class WorkspacesService {
  constructor(
    private readonly ds: DataSource,
    @InjectRepository(Workspace) private readonly workspaces: Repository<Workspace>,
    @InjectRepository(WorkspaceMember) private readonly members: Repository<WorkspaceMember>,
    @InjectRepository(User) private readonly users: Repository<User>,
  ) {}

  create(userId: string, name: string) {
    return this.ds.transaction(async (m) => {
      const ws = await m.save(m.create(Workspace, { name, ownerId: userId }));
      await m.save(m.create(WorkspaceMember, { workspaceId: ws.id, userId, role: 'owner' }));
      return ws;
    });
  }

  async listForUser(userId: string) {
    const rows = await this.members
      .createQueryBuilder('m')
      .innerJoin(Workspace, 'w', 'w.id = m.workspaceId')
      .where('m.userId = :userId', { userId })
      .select(['w.id AS id', 'w.name AS name', 'm.role AS role', 'w.createdAt AS "createdAt"'])
      .orderBy('w.createdAt', 'DESC')
      .getRawMany();
    return rows;
  }

  async listMembers(userId: string, workspaceId: string) {
    await this.requireRole(workspaceId, userId, ['owner', 'editor', 'viewer']);
    return this.members
      .createQueryBuilder('m')
      .innerJoin(User, 'u', 'u.id = m.userId')
      .where('m.workspaceId = :workspaceId', { workspaceId })
      .select(['u.id AS "userId"', 'u.email AS email', 'u.name AS name', 'm.role AS role'])
      .getRawMany();
  }

  async addMember(requesterId: string, workspaceId: string, email: string, role: Role) {
    await this.requireRole(workspaceId, requesterId, ['owner']);
    const user = await this.users.findOneBy({ email: email.toLowerCase() });
    if (!user) throw new NotFoundException('No user with that email');
    await this.members.save(this.members.create({ workspaceId, userId: user.id, role }));
    return { userId: user.id, email: user.email, role };
  }

  /**
   * Authorization primitive used by every workspace-scoped route.
   * Non-members get 404 (don't reveal the workspace exists); members with
   * too low a role get 403.
   */
  async requireRole(workspaceId: string, userId: string, allowed: Role[]): Promise<WorkspaceMember> {
    const membership = await this.members.findOneBy({ workspaceId, userId });
    if (!membership) throw new NotFoundException('Workspace not found');
    if (!allowed.includes(membership.role)) throw new ForbiddenException('Insufficient role');
    return membership;
  }
}
