import { publish } from "../bus/eventBus.js";
import { AppDataSource } from "../db/config.js";
import {
  lockUnpublished,
  markPublished
} from "../db/repositories/outboxRepository.js";
import { errorMessage } from "../errors/errorMessage.js";

export const OUTBOX_BATCH_SIZE = 100;

export interface RelayResult {
  published: number;
  failed: boolean;
}

export function relayOutbox(): Promise<RelayResult> {
  return AppDataSource.transaction(async (manager) => {
    const rows = await lockUnpublished(manager, OUTBOX_BATCH_SIZE);
    const published: string[] = [];
    let failed = false;

    for (const row of rows) {
      try {
        await publish(row.payload);
        published.push(row.id);
      } catch (error: unknown) {
        console.error(
          `outbox: publish of ${row.payload.type} ${row.payload.id} failed:`,
          errorMessage(error)
        );
        failed = true;
        break;
      }
    }

    if (published.length > 0) {
      await markPublished(manager, published);
    }
    return { published: published.length, failed };
  });
}
