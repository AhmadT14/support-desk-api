import { pingRabbitMq, errorMessage } from "../bus/eventBus.js";
import { AppDataSource } from "../db/config.js";
export type DependencyStatus = "up" | "down";

export interface HealthReport {
  postgres: DependencyStatus;
  rabbitmq: DependencyStatus;
}

const POSTGRES_CHECK_TIMEOUT_MS = 2000;
const RABBITMQ_CHECK_TIMEOUT_MS = 2000;

async function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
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

async function checkPostgres(): Promise<DependencyStatus> {
  try {
    await withTimeout(
      AppDataSource.query<unknown>("SELECT 1"),
      POSTGRES_CHECK_TIMEOUT_MS
    );
    return "up";
  } catch (error) {
    console.warn(
      "Health check: PostgreSQL is down:",
      error instanceof Error ? error.message : String(error)
    );
    return "down";
  }
}

async function checkRabbitMq(): Promise<DependencyStatus> {
  try {
    await withTimeout(pingRabbitMq(), RABBITMQ_CHECK_TIMEOUT_MS);
    return "up";
  } catch (error) {
    console.warn("Health check: RabbitMQ is down:", errorMessage(error));
    return "down";
  }
}

export async function checkHealth(): Promise<HealthReport> {
  return {
    postgres: await checkPostgres(),
    rabbitmq: await checkRabbitMq()
  };
}
