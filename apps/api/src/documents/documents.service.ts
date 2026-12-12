import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { WorkspacesService } from '../workspaces/workspaces.service';
import { Document } from './document.entity';
import { CreateDocumentDto, UpdateDocumentDto } from './documents.dto';

@Injectable()
export class DocumentsService {
  constructor(
    @InjectRepository(Document) private readonly docs: Repository<Document>,
    private readonly workspaces: WorkspacesService,
  ) {}

  async list(userId: string, workspaceId: string) {
    await this.workspaces.requireRole(workspaceId, userId, ['owner', 'editor', 'viewer']);
    return this.docs.find({
      where: { workspaceId },
      select: ['id', 'title', 'createdBy', 'createdAt', 'updatedAt'], // no content in list view
      order: { updatedAt: 'DESC' },
    });
  }

  async create(userId: string, workspaceId: string, dto: CreateDocumentDto) {
    await this.workspaces.requireRole(workspaceId, userId, ['owner', 'editor']);
    return this.docs.save(this.docs.create({ workspaceId, title: dto.title, createdBy: userId }));
  }

  async get(userId: string, workspaceId: string, id: string) {
    await this.workspaces.requireRole(workspaceId, userId, ['owner', 'editor', 'viewer']);
    return this.find(workspaceId, id);
  }

  async update(userId: string, workspaceId: string, id: string, dto: UpdateDocumentDto) {
    await this.workspaces.requireRole(workspaceId, userId, ['owner', 'editor']);
    const doc = await this.find(workspaceId, id);
    Object.assign(doc, dto);
    return this.docs.save(doc);
  }

  async remove(userId: string, workspaceId: string, id: string) {
    await this.workspaces.requireRole(workspaceId, userId, ['owner', 'editor']);
    const doc = await this.find(workspaceId, id);
    await this.docs.remove(doc);
  }

  /** Always scoped by workspaceId so a document id from another workspace can't be reached. */
  private async find(workspaceId: string, id: string) {
    const doc = await this.docs.findOneBy({ id, workspaceId });
    if (!doc) throw new NotFoundException('Document not found');
    return doc;
  }
}
