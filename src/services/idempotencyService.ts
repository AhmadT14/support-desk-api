import type { EntityManager } from "typeorm";
import { AppDataSource } from "../db/config.js";
import {
  isProcessed,
  markProcessed
} from "../db/repositories/processedEventRepository.js";
import type { Consumer } from "../domain/enums.js";

export function runOnce(
  consumer: Consumer,
  eventId: string,
  work: (manager: EntityManager) => Promise<void>
): Promise<boolean> {
  return AppDataSource.transaction(async (manager) => {
    const isFirstTime = await markProcessed(manager, consumer, eventId);
    if (!isFirstTime) {
      console.info(
        `${consumer}: event ${eventId} was already handled, skipping`
      );
      return false;
    }

    await work(manager);
    return true;
  });
}

export async function sendOnce(
  consumer: Consumer,
  eventId: string,
  send: () => Promise<void>
): Promise<void> {
  const manager = AppDataSource.manager;

  if (await isProcessed(manager, consumer, eventId)) {
    console.info(`${consumer}: event ${eventId} was already sent, skipping`);
    return;
  }

  await send();
  await markProcessed(manager, consumer, eventId);
}
