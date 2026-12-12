import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from './auth/auth.module';
import { CollabModule } from './collab/collab.module';
import { databaseUrl } from './common/config';
import { Document, DocumentVersion } from './documents/document.entity';
import { DocumentsModule } from './documents/documents.module';
import { HealthController } from './health/health.controller';
import { MetricsModule } from './metrics/metrics.module';
import { Init1700000000000 } from './migrations/1700000000000-init';
import { Realtime1700000001000 } from './migrations/1700000001000-realtime';
import { User } from './users/user.entity';
import { Workspace, WorkspaceMember } from './workspaces/workspace.entity';
import { WorkspacesModule } from './workspaces/workspaces.module';

@Module({
  imports: [
    TypeOrmModule.forRoot({
      type: 'postgres',
      url: databaseUrl(),
      entities: [User, Workspace, WorkspaceMember, Document, DocumentVersion],
      migrations: [Init1700000000000, Realtime1700000001000],
      migrationsRun: true, // schema changes only via migrations; never `synchronize`
      retryAttempts: 10,
      retryDelay: 2000,
      extra: { max: Number(process.env.DB_POOL_MAX ?? 10) },
    }),
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: Number(process.env.RATE_LIMIT ?? 100) }]),
    MetricsModule,
    AuthModule,
    WorkspacesModule,
    CollabModule,
    DocumentsModule,
  ],
  controllers: [HealthController],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}
