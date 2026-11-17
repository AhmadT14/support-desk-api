import { pingRabbitMq } from "../bus/eventBus.js";
import { AppDataSource } from "../db/config.js";

export type DependencyStatus = "up" | "down";

export interface HealthReport {
  postgres: DependencyStatus;
  rabbitmq: DependencyStatus;
}

function statusOf(check: Promise<unknown>): Promise<DependencyStatus> {
  return check.then(
    () => "up",
    () => "down"
  );
}

export async function checkHealth(): Promise<HealthReport> {
  const [postgres, rabbitmq] = await Promise.all([
    statusOf(AppDataSource.query("SELECT 1")),
    statusOf(pingRabbitMq())
  ]);

  return { postgres, rabbitmq };
}
