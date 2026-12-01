import {
  closeRabbitMq,
  connectRabbitMq,
  errorMessage
} from "../bus/eventBus.js";
import { AppDataSource } from "../db/config.js";
import { setTimeout } from "node:timers/promises";
import { onShutdown } from "../shutdown.js";
import { republishUnconfirmedTickets } from "../services/ticketService.js";
import { assignWaitingTickets } from "../services/assignmentService.js";

const INTERVAL_MS = 60 * 1000;
const stopping = new AbortController();

await AppDataSource.initialize();
connectRabbitMq();

async function run(): Promise<void> {
  while (!stopping.signal.aborted) {
    try {
      await republishUnconfirmedTickets();
    } catch (error: unknown) {
      console.error(
        `sweeper: unconfirmed tickets failed:`,
        errorMessage(error)
      );
    }
    try {
      await assignWaitingTickets(new Date());
    } catch (error: unknown) {
      console.error(`sweeper: waiting tickets failed:`, errorMessage(error));
    }
    try {
      await setTimeout(INTERVAL_MS, undefined, { signal: stopping.signal });
    } catch {
      return;
    }
  }
}

const running = run();

onShutdown("sweeper", async () => {
  stopping.abort();
  await running;
  await closeRabbitMq();
  await AppDataSource.destroy();
});
