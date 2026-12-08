import amqp, {
  type AmqpConnectionManager,
  type ChannelWrapper
} from "amqp-connection-manager";
import { env } from "../config/envValidationSchema.js";
import {
  assertTopology,
  DEAD_LETTER_QUEUE,
  EVENTS_EXCHANGE,
  LIVE_EXCHANGE,
  QUEUES,
  type QueueEventTypes,
  type QueueKey,
  type WorkQueue
} from "./topology.js";
import type { Channel, ConsumeMessage } from "amqplib";
import { setTimeout } from "node:timers/promises";
import { z } from "zod";
import { eventSchemas, type EventOf, type TicketEvent } from "./events.js";
import { DependencyUnavailable } from "../errors/appErrors.js";
import type { DeadLetterReason, TicketEventTypes } from "../domain/enums.js";
import { isPostgresUp } from "../db/probe.js";
import { randomUUID } from "node:crypto";
import { errorMessage } from "../errors/errorMessage.js";

const url = `amqp://${encodeURIComponent(env.RABBITMQ_USERNAME)}:${encodeURIComponent(
  env.RABBITMQ_PASSWORD
)}@${env.RABBITMQ_HOST}:${String(env.RABBITMQ_PORT)}`;

let connection: AmqpConnectionManager | undefined;
let publishChannel: ChannelWrapper | undefined;
let subscribeChannel: ChannelWrapper | undefined;
let currentSubscribeChannel: Channel | undefined;
let connected = false;
let blocked = false;
const POSTGRES_DOWN_DELAY_MS = 5000;

const PRECONDITION_FAILED = 406;

function onChannelError(defaultName: string) {
  return (error: unknown, { name }: { name?: string }): void => {
    const channelName = name ?? defaultName;
    if ((error as { code?: unknown } | null)?.code === PRECONDITION_FAILED) {
      console.error(
        `RabbitMQ channel ${channelName}: the topology on the broker doesn't match the code ` +
          `(a queue or exchange exists with different arguments). Fix or delete it, then restart:`,
        errorMessage(error)
      );
      process.exit(1);
    }
    console.error(
      `RabbitMQ channel ${channelName} error:`,
      errorMessage(error)
    );
  };
}

export function isKnownDown(): boolean {
  return !connected || blocked;
}

export function connectRabbitMq(): void {
  if (connection) {
    return;
  }

  connection = amqp.connect([url], {
    heartbeatIntervalInSeconds: 5,
    reconnectTimeInSeconds: 2
  });

  connection.on("connect", () => {
    connected = true;
    blocked = false;
    console.info("RabbitMQ connected");
  });

  connection.on("disconnect", ({ err }) => {
    connected = false;
    blocked = false;
    console.error("RabbitMQ disconnected:", errorMessage(err));
  });

  connection.on("connectFailed", ({ err }) => {
    console.error("RabbitMQ connect failed:", errorMessage(err));
  });

  connection.on("blocked", ({ reason }) => {
    blocked = true;
    console.warn("RabbitMQ blocked publishers:", reason);
  });

  connection.on("unblocked", () => {
    blocked = false;
    console.info("RabbitMQ unblocked publishers");
  });

  publishChannel = connection.createChannel({
    json: true,
    confirm: true,
    setup: assertTopology
  });

  publishChannel.on("error", onChannelError("publish"));
}

export async function closeRabbitMq(): Promise<void> {
  await stopConsuming();
  await subscribeChannel?.close();
  await publishChannel?.close();
  await connection?.close();
  subscribeChannel = undefined;
  currentSubscribeChannel = undefined;
  publishChannel = undefined;
  connection = undefined;
  connected = false;
  blocked = false;
}

const PUBLISH_CONFIRM_TIMEOUT_MS = 5000;

async function publishConfirmed(
  exchange: string,
  routingKey: string,
  payload: unknown,
  messageId: string
): Promise<void> {
  const channel = publishChannel;
  if (!channel) {
    throw new Error("connectRabbitMq() must be called before publishing");
  }

  if (isKnownDown()) {
    throw new DependencyUnavailable("RabbitMQ is not available");
  }

  try {
    await channel.publish(exchange, routingKey, payload, {
      persistent: true,
      messageId,
      contentType: "application/json",
      timeout: PUBLISH_CONFIRM_TIMEOUT_MS
    });
  } catch (error) {
    throw new DependencyUnavailable(
      `RabbitMQ did not confirm ${routingKey} ${messageId}: ${errorMessage(error)}`
    );
  }
}

export async function publish(event: TicketEvent): Promise<void> {
  const schema: z.ZodType = eventSchemas[event.type].publish;
  schema.parse(event);

  await publishConfirmed(EVENTS_EXCHANGE, event.type, event, event.id);
}

export async function publishLiveSignal(): Promise<void> {
  await publishConfirmed(LIVE_EXCHANGE, "", {}, randomUUID());
}

export async function publishToQueue(
  queue: string,
  payload: Record<string, unknown>,
  messageId: string
): Promise<void> {
  await publishConfirmed("", queue, payload, messageId);
}

const DEFAULT_PREFETCH = 10;
const inFlight = new Set<Promise<void>>();

function parseEvent(
  message: ConsumeMessage,
  allowed: readonly TicketEventTypes[]
): TicketEvent | undefined {
  let body: unknown;
  try {
    body = JSON.parse(message.content.toString());
  } catch {
    return undefined;
  }

  const type = (body as { type?: unknown } | null)?.type;
  if (!allowed.includes(type as TicketEventTypes)) {
    return undefined;
  }

  const schema: z.ZodType = eventSchemas[type as TicketEventTypes].consume;
  const parsed = schema.safeParse(body);
  return parsed.success ? (parsed.data as TicketEvent) : undefined;
}

const MAX_RETRY_DELAY_SECONDS = 30;

function retryDelayMs(message: ConsumeMessage): number {
  const deliveryCount = Number(
    message.properties.headers?.["x-delivery-count"] ?? 0
  );
  return Math.min(2 ** deliveryCount, MAX_RETRY_DELAY_SECONDS) * 1000;
}

function settle(consumer: string, settleMessage: () => void): void {
  try {
    settleMessage();
  } catch (error) {
    console.error(
      `${consumer}: could not ack/reject, the channel is gone (RabbitMQ will redeliver):`,
      errorMessage(error)
    );
  }
}

export interface DeadMessage {
  content: string;
  messageId: string | undefined;
  queue: string;
  reason: DeadLetterReason;
}

const xDeathSchema = z.array(
  z.object({
    queue: z.string(),
    reason: z.string()
  })
);

function toDeadMessage(message: ConsumeMessage): DeadMessage {
  const headers: Record<string, unknown> = message.properties.headers ?? {};
  const deaths = xDeathSchema.safeParse(headers["x-death"]);
  const latest = deaths.success ? deaths.data[0] : undefined;
  const lastDeathQueue = headers["x-last-death-queue"];

  return {
    content: message.content.toString(),
    messageId: message.properties.messageId as string | undefined,
    queue:
      latest?.queue ??
      (typeof lastDeathQueue === "string" ? lastDeathQueue : "unknown"),
    reason:
      (latest?.reason ?? headers["x-last-death-reason"]) === "delivery_limit"
        ? "delivery_limit"
        : "rejected"
  };
}

async function handleMessage<T>(
  channel: Channel,
  consumer: string,
  message: ConsumeMessage,
  decode: (message: ConsumeMessage) => T | undefined,
  handler: (decoded: T) => Promise<void>
): Promise<void> {
  const decoded = decode(message);
  if (decoded === undefined) {
    console.error(`${consumer}: invalid message, dead-lettering it`);
    settle(consumer, () => {
      channel.reject(message, false);
    });
    return;
  }

  try {
    await handler(decoded);
    settle(consumer, () => {
      channel.ack(message);
    });
  } catch (error) {
    if (
      error instanceof DependencyUnavailable ||
      isKnownDown() ||
      !(await isPostgresUp())
    ) {
      console.error(
        `${consumer}: a dependency is down, requeueing message ${String(message.properties.messageId)}:`,
        errorMessage(error)
      );
      await setTimeout(POSTGRES_DOWN_DELAY_MS);
      settle(consumer, () => {
        channel.nack(message, false, true);
      });
      return;
    }

    console.error(
      `${consumer}: failed message ${String(message.properties.messageId)}:`,
      errorMessage(error)
    );
    await setTimeout(retryDelayMs(message));
    settle(consumer, () => {
      channel.reject(message, true);
    });
  }
}

export function subscribe<Q extends QueueKey>(
  queue: Q,
  handler: (event: EventOf<QueueEventTypes<Q>>) => Promise<void>
): Promise<void> {
  const config: WorkQueue = QUEUES[queue];
  return consumeQueue(
    queue,
    config.name,
    config.prefetch ?? DEFAULT_PREFETCH,
    (message) =>
      parseEvent(message, config.events) as
        EventOf<QueueEventTypes<Q>> | undefined,
    handler
  );
}

export function subscribeLive(onSignal: () => void): void {
  if (!connection) {
    throw new Error("connectRabbitMq() must be called before subscribeLive()");
  }
  const channel = connection.createChannel({
    setup: async (ch: Channel) => {
      await ch.assertExchange(LIVE_EXCHANGE, "fanout", { durable: true });
      const { queue } = await ch.assertQueue("", {
        exclusive: true,
        autoDelete: true
      });
      await ch.bindQueue(queue, LIVE_EXCHANGE, "");
      await ch.consume(
        queue,
        () => {
          onSignal();
        },
        { noAck: true }
      );
    }
  });
  channel.on("error", onChannelError("live"));
}

export function subscribeDeadLetters(
  handler: (message: DeadMessage) => Promise<void>
): Promise<void> {
  return consumeQueue(
    "dead-letters",
    DEAD_LETTER_QUEUE,
    DEFAULT_PREFETCH,
    toDeadMessage,
    handler
  );
}

async function consumeQueue<T>(
  consumer: string,
  queue: string,
  prefetch: number,
  decode: (message: ConsumeMessage) => T | undefined,
  handler: (decoded: T) => Promise<void>
): Promise<void> {
  if (!connection) {
    throw new Error("connectRabbitMq() must be called before subscribing");
  }

  if (!subscribeChannel) {
    subscribeChannel = connection.createChannel({
      setup: async (channel: Channel) => {
        currentSubscribeChannel = channel;
        await assertTopology(channel);
      }
    });

    subscribeChannel.on("error", onChannelError("subscribe"));
  }

  await subscribeChannel.consume(
    queue,
    (message) => {
      const channel = currentSubscribeChannel;
      if (!channel) {
        return;
      }
      const work = handleMessage(channel, consumer, message, decode, handler);
      inFlight.add(work);
      void work.finally(() => inFlight.delete(work));
    },
    { prefetch }
  );
  console.info(`${consumer}: consuming ${queue}`);
}

export async function stopConsuming(): Promise<void> {
  await subscribeChannel?.cancelAll();
  await Promise.all(inFlight);
}

export async function pingRabbitMq(): Promise<void> {
  if (!publishChannel || isKnownDown()) {
    throw new DependencyUnavailable("RabbitMQ is not available");
  }
  await publishChannel.checkExchange(EVENTS_EXCHANGE);
}
