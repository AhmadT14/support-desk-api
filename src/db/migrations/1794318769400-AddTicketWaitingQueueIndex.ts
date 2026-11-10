import { MigrationInterface, QueryRunner } from "typeorm";

export class AddTicketWaitingQueueIndex1794318769400 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE INDEX "IDX_tickets_waiting_queue" ON "tickets" ("status", "priority" DESC, "createdAt")`
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "IDX_tickets_waiting_queue"`);
  }
}
