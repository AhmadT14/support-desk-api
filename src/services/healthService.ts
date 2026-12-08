import { pingRabbitMq } from "../bus/eventBus.js";
import { isPostgresUp, withTimeout } from "../db/probe.js";
import { errorMessage } from "../errors/errorMessage.js";
export type DependencyStatus = "up" | "down";

export interface HealthReport {
  postgres: DependencyStatus;
  rabbitmq: DependencyStatus;
}

const RABBITMQ_CHECK_TIMEOUT_MS = 2000;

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
    postgres: (await isPostgresUp()) ? "up" : "down",
    rabbitmq: await checkRabbitMq()
  };
}
