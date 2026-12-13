import { AppDataSource } from "../db/config.js";
import { onShutdown } from "../shutdown.js";
import { runEvery } from "./runEvery.js";
import { assignWaitingTickets } from "../services/assignmentService.js";
import { deleteOldPublishedOutbox } from "../services/outboxCleanupService.js";

const INTERVAL_MS = 60 * 1000;
const stopping = new AbortController();

await AppDataSource.initialize();

const running = runEvery("sweeper", INTERVAL_MS, stopping.signal, async () => {
  const now = new Date();
  await assignWaitingTickets(now);
  await deleteOldPublishedOutbox(now);
});

console.info("sweeper: worker started");

onShutdown("sweeper", async () => {
  stopping.abort();
  await running;
  await AppDataSource.destroy();
});
