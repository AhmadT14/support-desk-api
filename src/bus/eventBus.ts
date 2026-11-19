import amqp, {
  type AmqpConnectionManager,
  type ChannelWrapper
} from "amqp-connection-manager";
import { env } from "../config/envValidationSchema.js";
import { assertTopology, EVENTS_EXCHANGE } from "./topology.js";
import type { Channel, ConsumeMessage } from "amqplib";
import { setTimeout } from "node:timers/promises";
import type { z } from "zod";
import { eventSchemas, type TicketEvent } from "./events.js";
import { DependencyUnavailable } from "../errors/appErrors.js";
import { TICKET_EVENT_TYPES, type TicketEventTypes } from "../domain/enums.js";

const url = `amqp://${encodeURIComponent(env.RABBITMQ_USERNAME)}:${encodeURIComponent(
  env.RABBITMQ_PASSWORD
)}@${env.RABBITMQ_HOST}:${String(env.RABBITMQ_PORT)}`;

let connection: AmqpConnectionManager | undefined;
let publishChannel: ChannelWrapper | undefined;
let subscribeChannel: ChannelWrapper | undefined;
let currentSubscribeChannel: Channel | undefined;
let connected = false;
let blocked = false;

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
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

export async function publish(event: TicketEvent): Promise<void> {
  const schema: z.ZodType = eventSchemas[event.type].publish;
  schema.parse(event);

  const channel = publishChannel;
  if (!channel) {
    throw new Error("connectRabbitMq() must be called before publish()");
  }

  if (isKnownDown()) {
    throw new DependencyUnavailable("RabbitMQ is not available");
  }

  try {
    await channel.publish(EVENTS_EXCHANGE, event.type, event, {
      persistent: true,
      messageId: event.id,
      contentType: "application/json",
      timeout: PUBLISH_CONFIRM_TIMEOUT_MS
    });
  } catch (error) {
    throw new DependencyUnavailable(
      `RabbitMQ did not confirm ${event.type} ${event.id}: ${errorMessage(error)}`
    );
  }
}

export function publishInBackground(
  event: TicketEvent,
  onConfirmed?: () => Promise<void>
): void {
  publish(event)
    .then(async () => {
      await onConfirmed?.();
    })
    .catch((error: unknown) => {
      console.error(
        `Background publish failed for ${event.type} ${event.id}:`,
        errorMessage(error)
      );
    });
}

const PREFETCH = 10;
const inFlight = new Set<Promise<void>>();

function parseEvent(message: ConsumeMessage): TicketEvent | undefined {
  let body: unknown;
  try {
    body = JSON.parse(message.content.toString());
  } catch {
    return undefined;
  }

  const type = (body as { type?: unknown } | null)?.type;
  if (!TICKET_EVENT_TYPES.includes(type as TicketEventTypes)) {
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

async function handleMessage(
  channel: Channel,
  consumer: string,
  message: ConsumeMessage,
  handler: (event: TicketEvent) => Promise<void>
): Promise<void> {
  const event = parseEvent(message);
  if (!event) {
    console.error(`${consumer}: invalid message, dead-lettering it`);
    settle(consumer, () => {
      channel.reject(message, false);
    });
    return;
  }

  try {
    await handler(event);
    settle(consumer, () => {
      channel.ack(message);
    });
  } catch (error) {
    console.error(
      `${consumer}: failed ${event.type} ${event.id}:`,
      errorMessage(error)
    );
    await setTimeout(retryDelayMs(message));
    settle(consumer, () => {
      channel.reject(message, true);
    });
  }
}

export async function subscribe(
  consumer: string,
  queue: string,
  handler: (event: TicketEvent) => Promise<void>
): Promise<void> {
  if (!connection) {
    throw new Error("connectRabbitMq() must be called before subscribe()");
  }

  subscribeChannel ??= connection.createChannel({
    setup: async (channel: Channel) => {
      currentSubscribeChannel = channel;
      await assertTopology(channel);
    }
  });

  await subscribeChannel.consume(
    queue,
    (message) => {
      const channel = currentSubscribeChannel;
      if (!channel) {
        return;
      }
      const work = handleMessage(channel, consumer, message, handler);
      inFlight.add(work);
      void work.finally(() => inFlight.delete(work));
    },
    { prefetch: PREFETCH }
  );
  console.info(`${consumer}: consuming ${queue}`);
}

export async function stopConsuming(): Promise<void> {
  await subscribeChannel?.cancelAll();
  await Promise.all(inFlight);
}
