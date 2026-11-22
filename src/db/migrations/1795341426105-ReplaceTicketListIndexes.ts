import { MigrationInterface, QueryRunner } from "typeorm";

export class ReplaceTicketListIndexes1795341426105 implements MigrationInterface {
  name = "ReplaceTicketListIndexes1795341426105";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX "public"."IDX_tickets_assignee_status"`
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_tickets_created_id" ON "tickets"  ("createdAt", "id") `
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_tickets_assignee_created" ON "tickets"  ("assigneeId", "createdAt") `
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX "public"."IDX_tickets_assignee_created"`
    );
    await queryRunner.query(`DROP INDEX "public"."IDX_tickets_created_id"`);
    await queryRunner.query(
      `CREATE INDEX "IDX_tickets_assignee_status" ON "tickets" USING btree ("assigneeId", "status") `
    );
  }
}
