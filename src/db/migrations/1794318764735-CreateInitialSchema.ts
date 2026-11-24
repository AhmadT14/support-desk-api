import { MigrationInterface, QueryRunner } from "typeorm";

export class CreateInitialSchema1794318764735 implements MigrationInterface {
  name = "CreateInitialSchema1794318764735";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."role" AS ENUM('customer', 'agent', 'admin')`
    );
    await queryRunner.query(`CREATE TABLE "users" ("id" SERIAL NOT NULL, "email" character varying, "discordUserId" character varying, "passwordHash" character varying, "role" "public"."role" NOT NULL, "maxOpenTickets" integer, "lastAssignedAt" TIMESTAMP WITH TIME ZONE, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_97672ac88f789774dd47f7c8be3" UNIQUE ("email"), CONSTRAINT "UQ_222ec45689e6ba2e29826ee586d" UNIQUE ("discordUserId"), CONSTRAINT "CHK_users_max_open_tickets" CHECK (("role" = 'agent' AND "maxOpenTickets" IS NOT NULL AND "maxOpenTickets" > 0)
    OR ("role" <> 'agent' AND "maxOpenTickets" IS NULL)), CONSTRAINT "CHK_users_email_password_not_empty" CHECK ("email" <> '' AND "passwordHash" <> ''), CONSTRAINT "CHK_users_email_password_pair" CHECK (("email" IS NULL) = ("passwordHash" IS NULL)), CONSTRAINT "CHK_users_customer_identity" CHECK ("role" <> 'customer' OR "email" IS NOT NULL OR "discordUserId" IS NOT NULL), CONSTRAINT "CHK_users_staff_credentials" CHECK ("role" = 'customer' OR ("email" IS NOT NULL AND "passwordHash" IS NOT NULL)), CONSTRAINT "PK_a3ffb1c0c8416b9fc6f907b7433" PRIMARY KEY ("id"))`);
    await queryRunner.query(
      `CREATE TYPE "public"."category" AS ENUM('billing', 'bug', 'account_access', 'feature_request', 'how_to', 'other')`
    );
    await queryRunner.query(
      `CREATE TYPE "public"."language" AS ENUM('ar', 'en')`
    );
    await queryRunner.query(
      `CREATE TABLE "agent_skills" ("agentId" integer NOT NULL, "category" "public"."category" NOT NULL, "language" "public"."language" NOT NULL, CONSTRAINT "PK_8bf0b6a6af658d6a25e77c87ca5" PRIMARY KEY ("agentId", "category", "language"))`
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_agent_skills_category_language" ON "agent_skills"  ("category", "language") `
    );
    await queryRunner.query(
      `CREATE TYPE "public"."ticket_status" AS ENUM('new', 'triaged', 'assigned', 'resolved', 'closed')`
    );
    await queryRunner.query(
      `CREATE TYPE "public"."priority" AS ENUM('low', 'normal', 'high', 'urgent')`
    );
    await queryRunner.query(
      `CREATE TYPE "public"."source" AS ENUM('api', 'discord')`
    );
    await queryRunner.query(
      `CREATE TABLE "tickets" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "customerId" integer NOT NULL, "assigneeId" integer, "subject" text NOT NULL, "status" "public"."ticket_status" NOT NULL DEFAULT 'new', "priority" "public"."priority", "category" "public"."category", "source" "public"."source" NOT NULL, "sourceRef" character varying, "discordToken" character varying, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "createdEventPublishedAt" TIMESTAMP WITH TIME ZONE, "slaDueAt" TIMESTAMP WITH TIME ZONE, "firstAgentReplyAt" TIMESTAMP WITH TIME ZONE, "slaBreachedAt" TIMESTAMP WITH TIME ZONE, CONSTRAINT "UQ_27b5ef0860c8df1a178676f9a0e" UNIQUE ("sourceRef"), CONSTRAINT "CHK_tickets_assignee_matches_status" CHECK (("status" IN ('new', 'triaged')) = ("assigneeId" IS NULL)), CONSTRAINT "PK_343bc942ae261cf7a1377f48fd0" PRIMARY KEY ("id"))`
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_tickets_sla_due" ON "tickets"  ("slaDueAt") WHERE "status" IN ('triaged', 'assigned') AND "slaBreachedAt" IS NULL AND "firstAgentReplyAt" IS NULL`
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_tickets_created_unpublished" ON "tickets"  ("createdAt") WHERE "createdEventPublishedAt" IS NULL`
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_tickets_status_updated" ON "tickets"  ("status", "updatedAt") `
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_tickets_assignee_status" ON "tickets"  ("assigneeId", "status") `
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_tickets_customer_created" ON "tickets"  ("customerId", "createdAt") `
    );
    await queryRunner.query(
      `CREATE TABLE "ticket_messages" ("id" SERIAL NOT NULL, "ticketId" uuid NOT NULL, "authorId" integer NOT NULL, "body" text NOT NULL, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_37beb692dedf7eccb4e519ccec1" PRIMARY KEY ("id"))`
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_ticket_messages_ticket_created" ON "ticket_messages"  ("ticketId", "createdAt") `
    );
    await queryRunner.query(
      `CREATE TYPE "public"."method" AS ENUM('llm', 'rules')`
    );
    await queryRunner.query(
      `CREATE TYPE "public"."sentiment" AS ENUM('negative', 'neutral', 'positive')`
    );
    await queryRunner.query(
      `CREATE TABLE "triage_results" ("ticketId" uuid NOT NULL, "method" "public"."method" NOT NULL, "category" "public"."category" NOT NULL, "priority" "public"."priority" NOT NULL, "language" "public"."language" NOT NULL, "sentiment" "public"."sentiment" NOT NULL, "summary" character varying(280) NOT NULL, "promptVersion" integer NOT NULL, "latencyMs" integer NOT NULL, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_77b9c938574a7b62e1697e929da" PRIMARY KEY ("ticketId"))`
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_triage_results_created_at" ON "triage_results"  ("createdAt") `
    );
    await queryRunner.query(
      `CREATE TYPE "public"."outcome" AS ENUM('ok', 'invalid_output', 'timeout', 'error')`
    );
    await queryRunner.query(
      `CREATE TABLE "ai_calls" ("id" SERIAL NOT NULL, "ticketId" uuid NOT NULL, "model" character varying NOT NULL, "inputTokens" integer NOT NULL, "outputTokens" integer NOT NULL, "costMicroUsd" integer NOT NULL, "latencyMs" integer NOT NULL, "outcome" "public"."outcome" NOT NULL, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_072aa0bd7b20d78300b6d4d9b99" PRIMARY KEY ("id"))`
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_ai_calls_ticket" ON "ai_calls"  ("ticketId") `
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_ai_calls_created_at" ON "ai_calls"  ("createdAt") `
    );
    await queryRunner.query(
      `CREATE TYPE "public"."consumer" AS ENUM('triage', 'assignment', 'notifier')`
    );
    await queryRunner.query(
      `CREATE TABLE "processed_events" ("consumer" "public"."consumer" NOT NULL, "eventId" uuid NOT NULL, "processedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_9d3aec048091ffef44b52e69527" PRIMARY KEY ("consumer", "eventId"))`
    );
    await queryRunner.query(
      `CREATE TABLE "event_log" ("id" BIGSERIAL NOT NULL, "eventId" uuid NOT NULL, "type" character varying NOT NULL, "ticketId" uuid NOT NULL, "payload" jsonb NOT NULL, "occurredAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_4bdffc73a2d72c7cde9626d4b6d" UNIQUE ("eventId"), CONSTRAINT "PK_d8ccd9b5b44828ea378dd37e691" PRIMARY KEY ("id"))`
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_event_log_ticket" ON "event_log"  ("ticketId") `
    );
    await queryRunner.query(
      `CREATE TYPE "public"."dead_letter_reason" AS ENUM('rejected', 'delivery_limit')`
    );
    await queryRunner.query(
      `CREATE TABLE "dead_letters" ("id" SERIAL NOT NULL, "eventId" uuid NOT NULL, "type" character varying NOT NULL, "queue" character varying NOT NULL, "reason" "public"."dead_letter_reason" NOT NULL, "count" integer NOT NULL, "payload" jsonb NOT NULL, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "replayedAt" TIMESTAMP WITH TIME ZONE, CONSTRAINT "UQ_dead_letters_event_queue" UNIQUE ("eventId", "queue"), CONSTRAINT "PK_084e63809483fb0a9c48aae607f" PRIMARY KEY ("id"))`
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_dead_letters_created_at" ON "dead_letters"  ("createdAt") `
    );
    await queryRunner.query(
      `ALTER TABLE "agent_skills" ADD CONSTRAINT "FK_1cc2b83dd5631810bd32bd2ce96" FOREIGN KEY ("agentId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`
    );
    await queryRunner.query(
      `ALTER TABLE "tickets" ADD CONSTRAINT "FK_7a1f978a1c1a6b2b1133014b4b2" FOREIGN KEY ("customerId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`
    );
    await queryRunner.query(
      `ALTER TABLE "tickets" ADD CONSTRAINT "FK_4f127f7c92139971ec4cbbe0bd5" FOREIGN KEY ("assigneeId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`
    );
    await queryRunner.query(
      `ALTER TABLE "ticket_messages" ADD CONSTRAINT "FK_b01e2a35417efbe04c10828266f" FOREIGN KEY ("ticketId") REFERENCES "tickets"("id") ON DELETE CASCADE ON UPDATE NO ACTION`
    );
    await queryRunner.query(
      `ALTER TABLE "ticket_messages" ADD CONSTRAINT "FK_20732d6c17c639f3f155b26cf8b" FOREIGN KEY ("authorId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`
    );
    await queryRunner.query(
      `ALTER TABLE "triage_results" ADD CONSTRAINT "FK_77b9c938574a7b62e1697e929da" FOREIGN KEY ("ticketId") REFERENCES "tickets"("id") ON DELETE CASCADE ON UPDATE NO ACTION`
    );
    await queryRunner.query(
      `ALTER TABLE "ai_calls" ADD CONSTRAINT "FK_6e5f4f5555c4f10d928e5ad53ad" FOREIGN KEY ("ticketId") REFERENCES "tickets"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "ai_calls" DROP CONSTRAINT "FK_6e5f4f5555c4f10d928e5ad53ad"`
    );
    await queryRunner.query(
      `ALTER TABLE "triage_results" DROP CONSTRAINT "FK_77b9c938574a7b62e1697e929da"`
    );
    await queryRunner.query(
      `ALTER TABLE "ticket_messages" DROP CONSTRAINT "FK_20732d6c17c639f3f155b26cf8b"`
    );
    await queryRunner.query(
      `ALTER TABLE "ticket_messages" DROP CONSTRAINT "FK_b01e2a35417efbe04c10828266f"`
    );
    await queryRunner.query(
      `ALTER TABLE "tickets" DROP CONSTRAINT "FK_4f127f7c92139971ec4cbbe0bd5"`
    );
    await queryRunner.query(
      `ALTER TABLE "tickets" DROP CONSTRAINT "FK_7a1f978a1c1a6b2b1133014b4b2"`
    );
    await queryRunner.query(
      `ALTER TABLE "agent_skills" DROP CONSTRAINT "FK_1cc2b83dd5631810bd32bd2ce96"`
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_dead_letters_created_at"`
    );
    await queryRunner.query(`DROP TABLE "dead_letters"`);
    await queryRunner.query(`DROP TYPE "public"."dead_letter_reason"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_event_log_ticket"`);
    await queryRunner.query(`DROP TABLE "event_log"`);
    await queryRunner.query(`DROP TABLE "processed_events"`);
    await queryRunner.query(`DROP TYPE "public"."consumer"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_ai_calls_created_at"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_ai_calls_ticket"`);
    await queryRunner.query(`DROP TABLE "ai_calls"`);
    await queryRunner.query(`DROP TYPE "public"."outcome"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_triage_results_created_at"`
    );
    await queryRunner.query(`DROP TABLE "triage_results"`);
    await queryRunner.query(`DROP TYPE "public"."sentiment"`);
    await queryRunner.query(`DROP TYPE "public"."method"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_ticket_messages_ticket_created"`
    );
    await queryRunner.query(`DROP TABLE "ticket_messages"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_tickets_customer_created"`
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_tickets_assignee_status"`
    );
    await queryRunner.query(`DROP INDEX "public"."IDX_tickets_status_updated"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_tickets_created_unpublished"`
    );
    await queryRunner.query(`DROP INDEX "public"."IDX_tickets_sla_due"`);
    await queryRunner.query(`DROP TABLE "tickets"`);
    await queryRunner.query(`DROP TYPE "public"."source"`);
    await queryRunner.query(`DROP TYPE "public"."priority"`);
    await queryRunner.query(`DROP TYPE "public"."ticket_status"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_agent_skills_category_language"`
    );
    await queryRunner.query(`DROP TABLE "agent_skills"`);
    await queryRunner.query(`DROP TYPE "public"."language"`);
    await queryRunner.query(`DROP TYPE "public"."category"`);
    await queryRunner.query(`DROP TABLE "users"`);
    await queryRunner.query(`DROP TYPE "public"."role"`);
  }
}
