import { MigrationInterface, QueryRunner } from 'typeorm';

export class Realtime1700000001000 implements MigrationInterface {
  name = 'Realtime1700000001000';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`
      ALTER TABLE "documents" ADD COLUMN "state" bytea;
      CREATE TABLE "document_versions" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "documentId" uuid NOT NULL REFERENCES "documents"("id") ON DELETE CASCADE,
        "label" varchar NOT NULL,
        "content" text NOT NULL,
        "state" bytea NOT NULL,
        "createdBy" uuid NOT NULL REFERENCES "users"("id"),
        "createdAt" timestamp NOT NULL DEFAULT now()
      );
      CREATE INDEX "idx_versions_document" ON "document_versions" ("documentId", "createdAt" DESC);
    `);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`
      DROP TABLE "document_versions";
      ALTER TABLE "documents" DROP COLUMN "state";
    `);
  }
}
