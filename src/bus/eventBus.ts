import amqp from "amqplib";
import { env } from "../config/envValidationSchema.js";

const CONNECT_TIMEOUT_MS = 2000;

export async function pingRabbitMq(): Promise<void> {
  const connection = await amqp.connect(
    {
      protocol: "amqp",
      hostname: env.RABBITMQ_HOST,
      port: env.RABBITMQ_PORT,
      username: env.RABBITMQ_USERNAME,
      password: env.RABBITMQ_PASSWORD
    },
    { timeout: CONNECT_TIMEOUT_MS }
  );

  await connection.close();
}
