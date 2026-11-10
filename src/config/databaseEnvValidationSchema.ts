import { z } from "zod";

export const port = z.coerce
  .number({ error: "must be a port number, like 3000" })
  .int("must be a port number, like 3000")
  .min(1, "must be between 1 and 65535")
  .max(65535, "must be between 1 and 65535");

export const databaseEnvSchema = z.object({
  DATABASE_URL: z
    .string({ error: "is required" })
    .min(1, "is required")
    .startsWith("postgresql://", "must start with postgresql://"),
  DB_HOST: z.string({ error: "is required" }),
  DB_PORT: port.default(5432),
  DB_USERNAME: z.string({ error: "is required" }),
  DB_PASSWORD: z.string({ error: "is required" }),
  DB_NAME: z.string({ error: "is required" })
});
