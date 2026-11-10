import dotenv from "dotenv";
import type { z } from "zod";

dotenv.config({ quiet: true });

export function parseEnv<T extends z.ZodType>(schema: T): z.infer<T> {
  const parseResult = schema.safeParse(process.env);
  if (!parseResult.success) {
    const reported = new Set<string>();
    for (const issue of parseResult.error.issues) {
      const name = String(issue.path[0]);
      if (!reported.has(name)) {
        reported.add(name);
        console.error(`${name} ${issue.message}`);
      }
    }
    process.exit(1);
  }
  return parseResult.data;
}
