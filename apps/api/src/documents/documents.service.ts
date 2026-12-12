import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { CollabService } from '../collab/collab.service';
import { WorkspacesService } from '../workspaces/workspaces.service';
import { Document, DocumentVersion } from './document.entity';
import { CreateDocumentDto, CreateVersionDto, UpdateDocumentDto } from './documents.dto';

const ANY_MEMBER = ['owner', 'editor', 'viewer'] as const;
const CAN_EDIT = ['owner', 'editor'] as const;

@Injectable()
export class DocumentsService {
  constructor(
    @InjectRepository(Document) private readonly docs: Repository<Document>,
    @InjectRepository(DocumentVersion) private readonly versions: Repository<DocumentVersion>,
    private readonly workspaces: WorkspacesService,
    private readonly collab: CollabService,
  ) {}

  async list(userId: string, workspaceId: string) {
    await this.workspaces.requireRole(workspaceId, userId, [...ANY_MEMBER]);
    return this.docs.find({
      where: { workspaceId },
      select: ['id', 'title', 'createdBy', 'createdAt', 'updatedAt'], // no content in list view
      order: { updatedAt: 'DESC' },
    });
  }

  async create(userId: string, workspaceId: string, dto: CreateDocumentDto) {
    await this.workspaces.requireRole(workspaceId, userId, [...CAN_EDIT]);
    return this.docs.save(this.docs.create({ workspaceId, title: dto.title, createdBy: userId }));
  }

  async get(userId: string, workspaceId: string, id: string) {
    await this.workspaces.requireRole(workspaceId, userId, [...ANY_MEMBER]);
    const doc = await this.find(workspaceId, id);
    return { ...doc, content: this.collab.liveContent(id) ?? doc.content };
  }

  async update(userId: string, workspaceId: string, id: string, dto: UpdateDocumentDto) {
    await this.workspaces.requireRole(workspaceId, userId, [...CAN_EDIT]);
    const doc = await this.find(workspaceId, id);
    doc.title = dto.title;
    return this.docs.save(doc);
  }

  async remove(userId: string, workspaceId: string, id: string) {
    await this.workspaces.requireRole(workspaceId, userId, [...CAN_EDIT]);
    const doc = await this.find(workspaceId, id);
    this.collab.evict(id);
    await this.docs.remove(doc);
  }

  // ───────── version history ─────────

  async listVersions(userId: string, workspaceId: string, id: string) {
    await this.workspaces.requireRole(workspaceId, userId, [...ANY_MEMBER]);
    await this.find(workspaceId, id);
    return this.versions.find({
      where: { documentId: id },
      select: ['id', 'label', 'createdBy', 'createdAt'],
      order: { createdAt: 'DESC' },
      take: 100,
    });
  }

  async createVersion(userId: string, workspaceId: string, id: string, dto: CreateVersionDto) {
    await this.workspaces.requireRole(workspaceId, userId, [...CAN_EDIT]);
    await this.find(workspaceId, id);
    return this.collab.snapshot(id, userId, dto.label?.trim() || 'Manual save');
  }

  async getVersion(userId: string, workspaceId: string, id: string, versionId: string) {
    await this.workspaces.requireRole(workspaceId, userId, [...ANY_MEMBER]);
    await this.find(workspaceId, id);
    const v = await this.versions.findOne({
      where: { id: versionId, documentId: id },
      select: ['id', 'label', 'content', 'createdBy', 'createdAt'],
    });
    if (!v) throw new NotFoundException('Version not found');
    return v;
  }

  /** Restoring is itself undoable: the current state is snapshotted first. */
  async restoreVersion(userId: string, workspaceId: string, id: string, versionId: string) {
    await this.workspaces.requireRole(workspaceId, userId, [...CAN_EDIT]);
    await this.find(workspaceId, id);
    const v = await this.versions.findOne({
      where: { id: versionId, documentId: id },
      select: ['id', 'label', 'content', 'createdAt'],
    });
    if (!v) throw new NotFoundException('Version not found');
    await this.collab.snapshot(id, userId, `Before restoring "${v.label}"`);
    await this.collab.restoreText(id, v.content);
    return { restored: v.id };
  }

  /** Always scoped by workspaceId so a document id from another workspace can't be reached. */
  private async find(workspaceId: string, id: string) {
    const doc = await this.docs.findOneBy({ id, workspaceId });
    if (!doc) throw new NotFoundException('Document not found');
    return doc;
  }
}
