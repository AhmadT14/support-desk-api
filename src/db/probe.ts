import { AppDataSource } from "./config.js";

const POSTGRES_CHECK_TIMEOUT_MS = 2000;

export async function withTimeout<T>(
  promise: Promise<T>,
  ms: number
): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`Timed out after ${String(ms)} ms`));
    }, ms);
  });

  try {
    return await Promise.race([promise, timeout]);
  } finally {
    clearTimeout(timer);
  }
}
export async function isPostgresUp(): Promise<boolean> {
  try {
    await withTimeout(
      AppDataSource.query<unknown>("SELECT 1"),
      POSTGRES_CHECK_TIMEOUT_MS
    );
    return true;
  } catch (error) {
    console.warn(
      "PostgreSQL probe failed:",
      error instanceof Error ? error.message : String(error)
    );
    return false;
  }
}
