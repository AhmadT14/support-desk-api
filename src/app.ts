import { AppDataSource } from "./db/config.js";
import { env } from "./config/envValidationSchema.js";
import {
  closeRabbitMq,
  connectRabbitMq,
  subscribeLive
} from "./bus/eventBus.js";
import { onShutdown } from "./shutdown.js";
import { createApp } from "./createApp.js";
import { drainAll } from "./stream/liveClients.js";

await AppDataSource.initialize();
connectRabbitMq();
subscribeLive(drainAll);

const app = createApp();

const server = app.listen(env.PORT, () => {
  console.log(`Server is running on port ${String(env.PORT)}`);
});

onShutdown("api", async () => {
  await new Promise<void>((resolve, reject) => {
    server.closeAllConnections();
    server.close((error) => {
      if (error) {
        reject(error);
        return;
      }
      resolve();
    });
  });
  await closeRabbitMq();
  await AppDataSource.destroy();
});
