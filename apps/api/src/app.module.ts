import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from './auth/auth.module';
import { databaseUrl } from './common/config';
import { Document } from './documents/document.entity';
import { DocumentsModule } from './documents/documents.module';
import { HealthController } from './health/health.controller';
import { Init1700000000000 } from './migrations/1700000000000-init';
import { User } from './users/user.entity';
import { Workspace, WorkspaceMember } from './workspaces/workspace.entity';
import { WorkspacesModule } from './workspaces/workspaces.module';

@Module({
  imports: [
    TypeOrmModule.forRoot({
      type: 'postgres',
      url: databaseUrl(),
      entities: [User, Workspace, WorkspaceMember, Document],
      migrations: [Init1700000000000],
      migrationsRun: true, // schema changes only via migrations; never `synchronize`
      retryAttempts: 10,
      retryDelay: 2000,
    }),
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: Number(process.env.RATE_LIMIT ?? 100) }]),
    AuthModule,
    WorkspacesModule,
    DocumentsModule,
  ],
  controllers: [HealthController],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}
