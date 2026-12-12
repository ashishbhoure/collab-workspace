import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, UseGuards } from '@nestjs/common';
import { AuthUser, CurrentUser, JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CreateDocumentDto, CreateVersionDto, UpdateDocumentDto } from './documents.dto';
import { DocumentsService } from './documents.service';

const uuid = new ParseUUIDPipe();

@UseGuards(JwtAuthGuard)
@Controller('workspaces/:workspaceId/documents')
export class DocumentsController {
  constructor(private readonly svc: DocumentsService) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Param('workspaceId', uuid) wid: string) {
    return this.svc.list(user.id, wid);
  }

  @Post()
  create(@CurrentUser() user: AuthUser, @Param('workspaceId', uuid) wid: string, @Body() dto: CreateDocumentDto) {
    return this.svc.create(user.id, wid, dto);
  }

  @Get(':id')
  get(@CurrentUser() user: AuthUser, @Param('workspaceId', uuid) wid: string, @Param('id', uuid) id: string) {
    return this.svc.get(user.id, wid, id);
  }

  @Patch(':id')
  update(
    @CurrentUser() user: AuthUser,
    @Param('workspaceId', uuid) wid: string,
    @Param('id', uuid) id: string,
    @Body() dto: UpdateDocumentDto,
  ) {
    return this.svc.update(user.id, wid, id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@CurrentUser() user: AuthUser, @Param('workspaceId', uuid) wid: string, @Param('id', uuid) id: string) {
    return this.svc.remove(user.id, wid, id);
  }

  // ───────── version history ─────────

  @Get(':id/versions')
  versions(@CurrentUser() user: AuthUser, @Param('workspaceId', uuid) wid: string, @Param('id', uuid) id: string) {
    return this.svc.listVersions(user.id, wid, id);
  }

  @Post(':id/versions')
  createVersion(
    @CurrentUser() user: AuthUser,
    @Param('workspaceId', uuid) wid: string,
    @Param('id', uuid) id: string,
    @Body() dto: CreateVersionDto,
  ) {
    return this.svc.createVersion(user.id, wid, id, dto);
  }

  @Get(':id/versions/:versionId')
  version(
    @CurrentUser() user: AuthUser,
    @Param('workspaceId', uuid) wid: string,
    @Param('id', uuid) id: string,
    @Param('versionId', uuid) versionId: string,
  ) {
    return this.svc.getVersion(user.id, wid, id, versionId);
  }

  @Post(':id/versions/:versionId/restore')
  @HttpCode(200)
  restore(
    @CurrentUser() user: AuthUser,
    @Param('workspaceId', uuid) wid: string,
    @Param('id', uuid) id: string,
    @Param('versionId', uuid) versionId: string,
  ) {
    return this.svc.restoreVersion(user.id, wid, id, versionId);
  }
}
