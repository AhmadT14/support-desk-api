import { AppDataSource } from "../db/config.js";
import { onShutdown } from "../shutdown.js";
import { runSlaCheck } from "../services/slaService.js";
import { systemClock } from "../domain/sla.js";
import { runEvery } from "./runEvery.js";

const INTERVAL_MS = 30 * 1000;
const stopping = new AbortController();

await AppDataSource.initialize();

const running = runEvery("sla", INTERVAL_MS, stopping.signal, () =>
  runSlaCheck(systemClock)
);

console.info("sla: worker started");

onShutdown("sla", async () => {
  stopping.abort();
  await running;
  await AppDataSource.destroy();
});
