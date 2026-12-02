import { setTimeout } from "node:timers/promises";
import {
  closeRabbitMq,
  connectRabbitMq,
  errorMessage
} from "../bus/eventBus.js";
import { AppDataSource } from "../db/config.js";
import { OUTBOX_BATCH_SIZE, relayOutbox } from "../services/outboxService.js";
import { onShutdown } from "../shutdown.js";

const IDLE_MS = 500;
const stopping = new AbortController();

await AppDataSource.initialize();
connectRabbitMq();

async function run(): Promise<void> {
  while (!stopping.signal.aborted) {
    let count = 0;
    try {
      count = await relayOutbox();
    } catch (error: unknown) {
      console.error("outbox: relay failed:", errorMessage(error));
    }
    if (count === OUTBOX_BATCH_SIZE) continue;
    try {
      await setTimeout(IDLE_MS, undefined, { signal: stopping.signal });
    } catch {
      return;
    }
  }
}

const running = run();

onShutdown("outbox", async () => {
  stopping.abort();
  await running;
  await closeRabbitMq();
  await AppDataSource.destroy();
});
