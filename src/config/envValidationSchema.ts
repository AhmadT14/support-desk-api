import { z } from "zod";
import { databaseEnvSchema, port } from "./databaseEnvValidationSchema.js";
import { parseEnv } from "./parseEnv.js";

const envSchema = databaseEnvSchema.extend({
  // Server
  PORT: port.default(3000),
  PUBLIC_BASE_URL: z.url("must be a URL").default("http://localhost:3000"),

  // RabbitMQ
  RABBITMQ_HOST: z.string({ error: "is required" }),
  RABBITMQ_PORT: port.default(5672),
  RABBITMQ_USERNAME: z.string({ error: "is required" }),
  RABBITMQ_PASSWORD: z.string({ error: "is required" }),

  // Auth
  JWT_SECRET: z
    .string({ error: "is required" })
    .min(32, "must be at least 32 characters"),
  JWT_EXPIRES_IN: z.string().default("1h"),

  // Discord
  DISCORD_APP_ID: z.string(),
  DISCORD_PUBLIC_KEY: z.string(),
  DISCORD_BOT_TOKEN: z.string(),
  DISCORD_GUILD_ID: z.string(),
  DISCORD_ALERTS_WEBHOOK_URL: z.url("must be a URL")
});

export const env = parseEnv(envSchema);
