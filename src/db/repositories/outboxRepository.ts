import type { EntityManager } from "typeorm";
import type { z } from "zod";
import { eventSchemas, type TicketEvent } from "../../bus/events.js";
import { OutBox } from "../entities/OutBox.js";

export async function addToOutbox(
  manager: EntityManager,
  event: TicketEvent
): Promise<void> {
  const schema: z.ZodType = eventSchemas[event.type].publish;
  schema.parse(event);

  await manager
    .createQueryBuilder()
    .insert()
    .into(OutBox)
    .values({ eventId: event.id, type: event.type, payload: event })
    .orIgnore()
    .execute();
}

export async function lockUnpublished(
  manager: EntityManager,
  limit = 100
): Promise<Pick<OutBox, "id" | "payload">[]> {
  return manager.query<Pick<OutBox, "id" | "payload">[]>(
    `SELECT id, payload FROM outbox
     WHERE "publishedAt" IS NULL
     ORDER BY id
     LIMIT $1
     FOR UPDATE SKIP LOCKED`,
    [limit]
  );
}

export async function markPublished(
  manager: EntityManager,
  ids: string[]
): Promise<void> {
  await manager
    .createQueryBuilder()
    .update(OutBox)
    .set({ publishedAt: () => "now()" })
    .whereInIds(ids)
    .execute();

  return;
}
