import { AppDataSource } from "./db/config.js";
import { env } from "./config/envValidationSchema.js";
import {
  closeRabbitMq,
  connectRabbitMq,
  subscribeLive
} from "./bus/eventBus.js";
import { onShutdown } from "./shutdown.js";
import { createApp } from "./createApp.js";
import { closeAllClients, drainAll } from "./stream/liveClients.js";

await AppDataSource.initialize();
connectRabbitMq();
subscribeLive(drainAll);

const app = createApp();

const server = app.listen(env.PORT, () => {
  console.log(`Server is running on port ${String(env.PORT)}`);
});

const FORCE_CLOSE_AFTER_MS = 10_000;

onShutdown("api", async () => {
  await new Promise<void>((resolve, reject) => {
    const force = setTimeout(() => {
      console.warn(
        "api: requests still running after 10 s, closing their connections"
      );
      server.closeAllConnections();
    }, FORCE_CLOSE_AFTER_MS);

    server.close((error) => {
      clearTimeout(force);
      if (error) {
        reject(error);
        return;
      }
      resolve();
    });
    closeAllClients();
  });
  await closeRabbitMq();
  await AppDataSource.destroy();
});
