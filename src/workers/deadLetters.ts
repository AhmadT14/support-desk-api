import {
  closeRabbitMq,
  connectRabbitMq,
  subscribeDeadLetters
} from "../bus/eventBus.js";
import { AppDataSource } from "../db/config.js";
import { recordDeadLetter } from "../services/deadLetterService.js";
import { onShutdown } from "../shutdown.js";

await AppDataSource.initialize();
connectRabbitMq();

onShutdown("dead-letters", async () => {
  await closeRabbitMq();
  await AppDataSource.destroy();
});

await subscribeDeadLetters(recordDeadLetter);

console.info("dead-letters: worker started");
