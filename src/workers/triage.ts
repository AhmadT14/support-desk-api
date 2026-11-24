import { setTimeout } from "node:timers/promises";
import { closeRabbitMq, connectRabbitMq, subscribe } from "../bus/eventBus.js";
import { AppDataSource } from "../db/config.js";
import { runOnce } from "../services/idempotencyService.js";
import { onShutdown } from "../shutdown.js";

const failOnPurpose = process.env.TRIAGE_FAIL === "1";
const delayMs = Number(process.env.TRIAGE_DELAY_MS ?? 0);

await AppDataSource.initialize();
connectRabbitMq();

onShutdown("triage", async () => {
  await closeRabbitMq();
  await AppDataSource.destroy();
});

await subscribe("triage", "triage.q", async (event) => {
  if (failOnPurpose) {
    throw new Error("TRIAGE_FAIL=1, failing on purpose");
  }

  await runOnce("triage", event.id, async () => {
    await setTimeout(delayMs);
    console.info(`triage: handled ${event.id} for ticket ${event.ticketId}`);
  });
});
