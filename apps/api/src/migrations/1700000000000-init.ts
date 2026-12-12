import { MigrationInterface, QueryRunner } from 'typeorm';

export class Init1700000000000 implements MigrationInterface {
  name = 'Init1700000000000';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`
      CREATE TABLE "users" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "email" varchar NOT NULL UNIQUE,
        "passwordHash" varchar NOT NULL,
        "name" varchar NOT NULL,
        "createdAt" timestamp NOT NULL DEFAULT now()
      );
      CREATE TABLE "workspaces" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "name" varchar NOT NULL,
        "ownerId" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
        "createdAt" timestamp NOT NULL DEFAULT now()
      );
      CREATE TABLE "workspace_members" (
        "workspaceId" uuid NOT NULL REFERENCES "workspaces"("id") ON DELETE CASCADE,
        "userId" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
        "role" varchar NOT NULL CHECK ("role" IN ('owner','editor','viewer')),
        PRIMARY KEY ("workspaceId", "userId")
      );
      CREATE INDEX "idx_members_user" ON "workspace_members" ("userId");
      CREATE TABLE "documents" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "workspaceId" uuid NOT NULL REFERENCES "workspaces"("id") ON DELETE CASCADE,
        "title" varchar NOT NULL,
        "content" text NOT NULL DEFAULT '',
        "createdBy" uuid NOT NULL REFERENCES "users"("id"),
        "createdAt" timestamp NOT NULL DEFAULT now(),
        "updatedAt" timestamp NOT NULL DEFAULT now()
      );
      CREATE INDEX "idx_documents_workspace" ON "documents" ("workspaceId");
    `);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`
      DROP TABLE "documents";
      DROP TABLE "workspace_members";
      DROP TABLE "workspaces";
      DROP TABLE "users";
    `);
  }
}
