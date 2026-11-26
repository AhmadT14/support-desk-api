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
  JWT_EXPIRES_IN: z
    .string()
    .regex(/^\d+[smhd]$/, "must be a number followed by s, m, h or d, like 1h")
    .default("1h"),

  // Discord
  DISCORD_APP_ID: z.string().min(1),
  DISCORD_PUBLIC_KEY: z
    .string()
    .regex(
      /^[0-9a-f]{64}$/i,
      "must be the 64-character hex Public Key from the Developer Portal"
    ),
  DISCORD_BOT_TOKEN: z.string().min(1),
  DISCORD_ALERTS_WEBHOOK_URL: z.preprocess(
    (value) => (value === "" ? undefined : value),
    z.url("must be a URL").optional()
  ),
  //LLM
  LLM_API_KEY: z.preprocess(
    (value) => (value === "" ? undefined : value),
    z.string().min(1).optional()
  ),
  LLM_MODEL: z.string().min(1).default("gemini-3.5-flash-lite")
});

export const env = parseEnv(envSchema);
