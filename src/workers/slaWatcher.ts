import {
  closeRabbitMq,
  connectRabbitMq,
  errorMessage
} from "../bus/eventBus.js";
import { AppDataSource } from "../db/config.js";
import { setTimeout } from "node:timers/promises";
import { onShutdown } from "../shutdown.js";
import { runSlaCheck } from "../services/slaService.js";
import { systemClock } from "../domain/sla.js";

const INTERVAL_MS = 30 * 1000;
const stopping = new AbortController();

await AppDataSource.initialize();
connectRabbitMq();

async function run(): Promise<void> {
  while (!stopping.signal.aborted) {
    try {
      await runSlaCheck(systemClock);
    } catch (error: unknown) {
      console.error(`sla: run failed:`, errorMessage(error));
    }
    try {
      await setTimeout(INTERVAL_MS, undefined, { signal: stopping.signal });
    } catch {
      return;
    }
  }
}

const running = run();

onShutdown("sla", async () => {
  stopping.abort();
  await running;
  await closeRabbitMq();
  await AppDataSource.destroy();
});
