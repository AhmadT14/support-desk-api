import { setTimeout } from "node:timers/promises";
import {
  closeRabbitMq,
  connectRabbitMq,
  isKnownDown
} from "../bus/eventBus.js";
import { AppDataSource } from "../db/config.js";
import {
  OUTBOX_BATCH_SIZE,
  relayOutbox,
  type RelayResult
} from "../services/outboxService.js";
import { onShutdown } from "../shutdown.js";
import { errorMessage } from "../errors/errorMessage.js";

const IDLE_MS = 500;
const MAX_BACKOFF_MS = 10_000;
const stopping = new AbortController();

await AppDataSource.initialize();
connectRabbitMq();

async function run(): Promise<void> {
  let delay = IDLE_MS;
  while (!stopping.signal.aborted) {
    if (isKnownDown()) {
      delay = IDLE_MS;
    } else {
      let result: RelayResult = { published: 0, failed: true };
      try {
        result = await relayOutbox();
      } catch (error: unknown) {
        console.error("outbox: relay failed:", errorMessage(error));
      }
      if (result.published > 0) {
        console.info(`outbox: published ${String(result.published)} events`);
      }
      if (!result.failed && result.published === OUTBOX_BATCH_SIZE) {
        delay = IDLE_MS;
        continue;
      }
      delay = result.failed ? Math.min(delay * 2, MAX_BACKOFF_MS) : IDLE_MS;
    }
    try {
      await setTimeout(delay, undefined, { signal: stopping.signal });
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

console.info("outbox: worker started");
