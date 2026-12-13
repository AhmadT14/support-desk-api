import {
  closeRabbitMq,
  connectRabbitMq,
  publishLiveSignal,
  subscribe
} from "../bus/eventBus.js";
import { AppDataSource } from "../db/config.js";
import { insertEventLog } from "../db/repositories/eventLogRepository.js";
import { onShutdown } from "../shutdown.js";

await AppDataSource.initialize();
connectRabbitMq();

onShutdown("event-log", async () => {
  await closeRabbitMq();
  await AppDataSource.destroy();
});

await subscribe("eventlog", async (event) => {
  await insertEventLog(event);
  await publishLiveSignal();
  console.info(`event-log: saved ${event.type} for ticket ${event.ticketId}`);
});

console.info("event-log: worker started");
