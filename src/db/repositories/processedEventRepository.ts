import type { EntityManager } from "typeorm";
import type { Consumer } from "../../domain/enums.js";
import { ProcessedEvent } from "../entities/ProcessedEvent.js";

export async function markProcessed(
  manager: EntityManager,
  consumer: Consumer,
  eventId: string
): Promise<boolean> {
  const result = await manager
    .createQueryBuilder()
    .insert()
    .into(ProcessedEvent)
    .values({ consumer, eventId })
    .orIgnore()
    .returning(["eventId"])
    .execute();

  return (result.raw as unknown[]).length > 0;
}

export function isProcessed(
  manager: EntityManager,
  consumer: Consumer,
  eventId: string
): Promise<boolean> {
  return manager.exists(ProcessedEvent, { where: { consumer, eventId } });
}
