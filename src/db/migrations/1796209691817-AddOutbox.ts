import { MigrationInterface, QueryRunner } from "typeorm";

export class AddOutbox1796209691817 implements MigrationInterface {
  name = "AddOutbox1796209691817";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "outbox" ("id" BIGSERIAL NOT NULL, "eventId" uuid NOT NULL, "type" character varying NOT NULL, "payload" jsonb NOT NULL, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "publishedAt" TIMESTAMP WITH TIME ZONE, CONSTRAINT "UQ_98f38b8a953ee6e62a6526fb03b" UNIQUE ("eventId"), CONSTRAINT "PK_340ab539f309f03bdaa14aa7649" PRIMARY KEY ("id"))`
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_outbox_unpublished" ON "outbox"  ("id") WHERE "publishedAt" IS NULL`
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_tickets_created_unpublished"`
    );
    await queryRunner.query(
      `ALTER TABLE "tickets" DROP COLUMN "createdEventPublishedAt"`
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "tickets" ADD "createdEventPublishedAt" TIMESTAMP WITH TIME ZONE`
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_tickets_created_unpublished" ON "tickets"  ("createdAt") WHERE "createdEventPublishedAt" IS NULL`
    );
    await queryRunner.query(`DROP INDEX "public"."IDX_outbox_unpublished"`);
    await queryRunner.query(`DROP TABLE "outbox"`);
  }
}
