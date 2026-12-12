import { Module } from '@nestjs/common';
import { WorkspacesModule } from '../workspaces/workspaces.module';
import { CollabService } from './collab.service';

@Module({
  imports: [WorkspacesModule],
  providers: [CollabService],
  exports: [CollabService],
})
export class CollabModule {}
