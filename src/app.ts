import { AppDataSource } from "./db/config.js";
import { env } from "./config/envValidationSchema.js";
import { connectRabbitMq } from "./bus/eventBus.js";
import { createApp } from "./createApp.js";

await AppDataSource.initialize();
connectRabbitMq();

const app = createApp();

app.listen(env.PORT, () => {
  console.log(`Server is running on port ${String(env.PORT)}`);
});
