import type { Channel } from "amqplib";
import { TICKET_EVENT_TYPES, type TicketEventTypes } from "../domain/enums.js";

export const EVENTS_EXCHANGE = "support.events";
export const DLX_EXCHANGE = "support.dlx";
export const LIVE_EXCHANGE = "support.live";
export const DEAD_LETTER_QUEUE = "support.dead";

export interface WorkQueue {
  name: string;
  events: readonly TicketEventTypes[];
  singleActiveConsumer?: boolean;
  prefetch?: number;
}

export const QUEUES = {
  triage: { name: "triage.q", events: ["ticket.created"], prefetch: 3 },
  assignment: {
    name: "assignment.q",
    events: ["ticket.triaged", "ticket.resolved"]
  },
  notifier: { name: "notifier.q", events: TICKET_EVENT_TYPES },
  eventlog: {
    name: "eventlog.q",
    events: TICKET_EVENT_TYPES,
    singleActiveConsumer: true,
    prefetch: 1
  }
} as const satisfies Record<string, WorkQueue>;

export type QueueKey = keyof typeof QUEUES;
export type QueueEventTypes<Q extends QueueKey> =
  (typeof QUEUES)[Q]["events"][number];

const workQueueArgs = {
  "x-queue-type": "quorum",
  "x-delivery-limit": 5,
  "x-dead-letter-exchange": DLX_EXCHANGE
};

function routingKeys(queue: WorkQueue): readonly string[] {
  return queue.events === TICKET_EVENT_TYPES ? ["#"] : queue.events;
}

export async function assertTopology(channel: Channel): Promise<void> {
  await channel.assertExchange(EVENTS_EXCHANGE, "topic", { durable: true });
  await channel.assertExchange(DLX_EXCHANGE, "fanout", { durable: true });
  await channel.assertExchange(LIVE_EXCHANGE, "fanout", { durable: true });

  for (const queue of Object.values(QUEUES) as WorkQueue[]) {
    await channel.assertQueue(queue.name, {
      durable: true,
      arguments: queue.singleActiveConsumer
        ? { ...workQueueArgs, "x-single-active-consumer": true }
        : workQueueArgs
    });
    for (const key of routingKeys(queue)) {
      await channel.bindQueue(queue.name, EVENTS_EXCHANGE, key);
    }
  }

  await channel.assertQueue(DEAD_LETTER_QUEUE, {
    durable: true,
    arguments: { "x-delivery-limit": -1, "x-queue-type": "quorum" }
  });
  await channel.bindQueue(DEAD_LETTER_QUEUE, DLX_EXCHANGE, "");
}
