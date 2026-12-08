import type { EntityManager } from "typeorm";
import type { z } from "zod";
import { eventSchemas, type TicketEvent } from "../../bus/events.js";
import { AppDataSource } from "../config.js";
import { Outbox } from "../entities/Outbox.js";

export async function addToOutbox(
  manager: EntityManager,
  event: TicketEvent
): Promise<void> {
  const schema: z.ZodType = eventSchemas[event.type].publish;
  schema.parse(event);

  await manager
    .createQueryBuilder()
    .insert()
    .into(Outbox)
    .values({ eventId: event.id, type: event.type, payload: event })
    .orIgnore()
    .execute();
}

export async function lockUnpublished(
  manager: EntityManager,
  limit = 100
): Promise<Pick<Outbox, "id" | "payload">[]> {
  return manager.query<Pick<Outbox, "id" | "payload">[]>(
    `SELECT id, payload FROM outbox
     WHERE "publishedAt" IS NULL
     ORDER BY id
     LIMIT $1
     FOR UPDATE`,
    [limit]
  );
}

export async function markPublished(
  manager: EntityManager,
  ids: string[]
): Promise<void> {
  await manager
    .createQueryBuilder()
    .update(Outbox)
    .set({ publishedAt: () => "now()" })
    .whereInIds(ids)
    .execute();
}

export async function deletePublishedBefore(
  before: Date,
  limit: number
): Promise<number> {
  const result = await AppDataSource.createQueryBuilder()
    .delete()
    .from(Outbox)
    .where(
      `id IN (SELECT id FROM outbox WHERE "publishedAt" < :before LIMIT :limit)`,
      { before, limit }
    )
    .execute();
  return result.affected ?? 0;
}
