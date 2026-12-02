import { errorMessage, publish } from "../bus/eventBus.js";
import { AppDataSource } from "../db/config.js";
import {
  lockUnpublished,
  markPublished
} from "../db/repositories/outboxRepository.js";

export const OUTBOX_BATCH_SIZE = 100;

export function relayOutbox(): Promise<number> {
  return AppDataSource.transaction(async (manager) => {
    const rows = await lockUnpublished(manager, OUTBOX_BATCH_SIZE);
    const published: string[] = [];

    for (const row of rows) {
      try {
        await publish(row.payload);
        published.push(row.id);
      } catch (error: unknown) {
        console.error(
          `outbox: publish of ${row.payload.type} ${row.payload.id} failed:`,
          errorMessage(error)
        );
        break;
      }
    }

    if (published.length > 0) {
      await markPublished(manager, published);
    }
    return published.length;
  });
}
