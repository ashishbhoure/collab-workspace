import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, UseGuards } from '@nestjs/common';
import { AuthUser, CurrentUser, JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CreateDocumentDto, UpdateDocumentDto } from './documents.dto';
import { DocumentsService } from './documents.service';

@UseGuards(JwtAuthGuard)
@Controller('workspaces/:workspaceId/documents')
export class DocumentsController {
  constructor(private readonly svc: DocumentsService) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Param('workspaceId', ParseUUIDPipe) wid: string) {
    return this.svc.list(user.id, wid);
  }

  @Post()
  create(@CurrentUser() user: AuthUser, @Param('workspaceId', ParseUUIDPipe) wid: string, @Body() dto: CreateDocumentDto) {
    return this.svc.create(user.id, wid, dto);
  }

  @Get(':id')
  get(@CurrentUser() user: AuthUser, @Param('workspaceId', ParseUUIDPipe) wid: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.svc.get(user.id, wid, id);
  }

  @Patch(':id')
  update(
    @CurrentUser() user: AuthUser,
    @Param('workspaceId', ParseUUIDPipe) wid: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateDocumentDto,
  ) {
    return this.svc.update(user.id, wid, id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@CurrentUser() user: AuthUser, @Param('workspaceId', ParseUUIDPipe) wid: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.svc.remove(user.id, wid, id);
  }
}
