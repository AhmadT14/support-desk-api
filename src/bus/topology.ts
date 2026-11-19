import type { Channel } from "amqplib";

export const EVENTS_EXCHANGE = "support.events";
export const DLX_EXCHANGE = "support.dlx";
export const LIVE_EXCHANGE = "support.live";

const workQueueArgs = {
  "x-queue-type": "quorum",
  "x-delivery-limit": 5,
  "x-dead-letter-exchange": DLX_EXCHANGE
};

export async function assertTopology(channel: Channel): Promise<void> {
  await channel.assertExchange(EVENTS_EXCHANGE, "topic", { durable: true });
  await channel.assertExchange(DLX_EXCHANGE, "fanout", { durable: true });
  await channel.assertExchange(LIVE_EXCHANGE, "fanout", { durable: true });

  await channel.assertQueue("triage.q", {
    durable: true,
    arguments: workQueueArgs
  });
  await channel.bindQueue("triage.q", EVENTS_EXCHANGE, "ticket.created");

  await channel.assertQueue("assignment.q", {
    durable: true,
    arguments: workQueueArgs
  });
  await channel.bindQueue("assignment.q", EVENTS_EXCHANGE, "ticket.triaged");
  await channel.bindQueue("assignment.q", EVENTS_EXCHANGE, "ticket.resolved");

  await channel.assertQueue("notifier.q", {
    durable: true,
    arguments: workQueueArgs
  });
  await channel.bindQueue("notifier.q", EVENTS_EXCHANGE, "#");

  await channel.assertQueue("eventlog.q", {
    durable: true,
    arguments: { ...workQueueArgs, "x-single-active-consumer": true }
  });
  await channel.bindQueue("eventlog.q", EVENTS_EXCHANGE, "#");

  await channel.assertQueue("support.dead", {
    durable: true,
    arguments: { "x-queue-type": "quorum" }
  });
  await channel.bindQueue("support.dead", DLX_EXCHANGE, "");
}
