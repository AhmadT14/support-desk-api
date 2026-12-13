import { MigrationInterface, QueryRunner } from "typeorm";

export class AddNotifierConsumers1797150790870 implements MigrationInterface {
  name = "AddNotifierConsumers1797150790870";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TYPE "public"."consumer" ADD VALUE 'notifier_staff'`
    );
    await queryRunner.query(
      `ALTER TYPE "public"."consumer" ADD VALUE 'notifier_followup'`
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DELETE FROM "processed_events" WHERE "consumer" IN ('notifier_staff', 'notifier_followup')`
    );
    await queryRunner.query(
      `CREATE TYPE "public"."consumer_old" AS ENUM('triage', 'assignment', 'notifier')`
    );
    await queryRunner.query(
      `ALTER TABLE "processed_events" ALTER COLUMN "consumer" TYPE "public"."consumer_old" USING "consumer"::"text"::"public"."consumer_old"`
    );
    await queryRunner.query(`DROP TYPE "public"."consumer"`);
    await queryRunner.query(
      `ALTER TYPE "public"."consumer_old" RENAME TO "consumer"`
    );
  }
}
