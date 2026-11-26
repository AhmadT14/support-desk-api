import type { ConsumeMessage } from "amqplib";
import { beforeEach, describe, expect, expectTypeOf, it, vi } from "vitest";
import type * as EventBusModule from "../../../src/bus/eventBus.js";
import type * as TopologyModule from "../../../src/bus/topology.js";
import {
  ticketCreated,
  ticketResolved,
  type TicketEvent
} from "../../../src/bus/events.js";

const mocks = vi.hoisted(() => {
  const listeners = new Map<string, (payload: unknown) => void>();
  const consumers: ((message: unknown) => void)[] = [];
  const rawChannel = { ack: vi.fn(), reject: vi.fn(), nack: vi.fn() };
  const publishWrapper = { publish: vi.fn(), close: vi.fn(), on: vi.fn() };
  const subscribeWrapper = {
    consume: vi.fn(),
    cancelAll: vi.fn(),
    close: vi.fn(),
    on: vi.fn()
  };
  const connection = {
    on: vi.fn((event: string, listener: (payload: unknown) => void) => {
      listeners.set(event, listener);
    }),
    createChannel: vi.fn(
      (options: {
        json?: boolean;
        setup?: (channel: unknown) => Promise<void>;
      }) => {
        if (options.json) {
          return publishWrapper;
        }
        void options.setup?.(rawChannel);
        return subscribeWrapper;
      }
    ),
    close: vi.fn()
  };

  return {
    listeners,
    consumers,
    rawChannel,
    publishWrapper,
    subscribeWrapper,
    connection,
    connect: vi.fn(() => connection),
    sleep: vi.fn(),
    isPostgresUp: vi.fn()
  };
});

vi.mock("amqp-connection-manager", () => ({
  default: { connect: mocks.connect }
}));
vi.mock("../../../src/db/probe.js", () => ({
  isPostgresUp: mocks.isPostgresUp
}));
vi.mock("node:timers/promises", () => ({ setTimeout: mocks.sleep }));
vi.mock("../../../src/bus/topology.js", async (importOriginal) => ({
  ...(await importOriginal<typeof TopologyModule>()),
  assertTopology: vi.fn(() => Promise.resolve())
}));
vi.mock("../../../src/config/envValidationSchema.js", () => ({
  env: {
    RABBITMQ_USERNAME: "guest",
    RABBITMQ_PASSWORD: "guest",
    RABBITMQ_HOST: "localhost",
    RABBITMQ_PORT: 5672
  }
}));

const TICKET_ID = "3a7e4b11-2c5d-4e6f-8a9b-0c1d2e3f4a5b";
const event = ticketCreated(TICKET_ID, { customerId: 42, source: "api" });

let bus: typeof EventBusModule;

beforeEach(async () => {
  vi.clearAllMocks();
  mocks.listeners.clear();
  mocks.consumers.length = 0;

  mocks.rawChannel.ack.mockImplementation(() => undefined);
  mocks.publishWrapper.publish.mockResolvedValue(undefined);
  mocks.publishWrapper.close.mockResolvedValue(undefined);
  mocks.subscribeWrapper.consume.mockImplementation(
    (_queue: string, onMessage: (message: unknown) => void) => {
      mocks.consumers.push(onMessage);
      return Promise.resolve();
    }
  );
  mocks.subscribeWrapper.cancelAll.mockResolvedValue(undefined);
  mocks.subscribeWrapper.close.mockResolvedValue(undefined);
  mocks.connection.close.mockResolvedValue(undefined);
  mocks.sleep.mockResolvedValue(undefined);
  mocks.isPostgresUp.mockResolvedValue(true);

  vi.spyOn(console, "info").mockImplementation(() => undefined);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  vi.spyOn(console, "error").mockImplementation(() => undefined);

  vi.resetModules();
  bus = await import("../../../src/bus/eventBus.js");
});

function connectAndGoUp(): void {
  bus.connectRabbitMq();
  mocks.listeners.get("connect")?.({});
}

function message(
  content: string,
  headers: Record<string, unknown> = {}
): ConsumeMessage {
  return {
    content: Buffer.from(content),
    fields: { deliveryTag: 1 },
    properties: { messageId: event.id, headers }
  } as unknown as ConsumeMessage;
}

function deliver(consumeMessage: ConsumeMessage): void {
  const onMessage = mocks.consumers.at(-1);
  if (!onMessage) {
    throw new Error("nothing is consuming");
  }
  onMessage(consumeMessage);
}

async function deliverAndWait(consumeMessage: ConsumeMessage): Promise<void> {
  deliver(consumeMessage);
  await bus.stopConsuming();
}

describe("publish", () => {
  it("refuses to publish before connectRabbitMq is called", async () => {
    await expect(bus.publish(event)).rejects.toThrow(
      "connectRabbitMq() must be called before publishing"
    );
  });

  it("fails fast with DependencyUnavailable while RabbitMQ is down", async () => {
    bus.connectRabbitMq();

    await expect(bus.publish(event)).rejects.toMatchObject({
      name: "DependencyUnavailable"
    });
    expect(mocks.publishWrapper.publish).not.toHaveBeenCalled();
  });

  it("fails fast while RabbitMQ is blocking publishers", async () => {
    connectAndGoUp();
    mocks.listeners.get("blocked")?.({ reason: "low disk" });

    await expect(bus.publish(event)).rejects.toMatchObject({
      name: "DependencyUnavailable"
    });
    expect(mocks.publishWrapper.publish).not.toHaveBeenCalled();
  });

  it("fails fast again after RabbitMQ disconnects", async () => {
    connectAndGoUp();
    mocks.listeners.get("disconnect")?.({ err: new Error("connection lost") });

    await expect(bus.publish(event)).rejects.toMatchObject({
      name: "DependencyUnavailable"
    });
  });

  it("publishes to support.events with the event type as the routing key", async () => {
    connectAndGoUp();

    await bus.publish(event);

    expect(mocks.publishWrapper.publish).toHaveBeenCalledWith(
      "support.events",
      "ticket.created",
      event,
      {
        persistent: true,
        messageId: event.id,
        contentType: "application/json",
        timeout: 5000
      }
    );
  });

  it("turns a missing confirm into DependencyUnavailable", async () => {
    connectAndGoUp();
    mocks.publishWrapper.publish.mockRejectedValue(new Error("timeout"));

    await expect(bus.publish(event)).rejects.toMatchObject({
      name: "DependencyUnavailable"
    });
  });

  it("rejects an invalid event without publishing it", async () => {
    connectAndGoUp();
    const invalid = {
      ...event,
      data: { customerId: "42", source: "api" }
    } as unknown as TicketEvent;

    await expect(bus.publish(invalid)).rejects.toThrow();
    expect(mocks.publishWrapper.publish).not.toHaveBeenCalled();
  });
});

describe("publishToQueue", () => {
  it("publishes straight to the queue through the default exchange", async () => {
    connectAndGoUp();
    const payload = { id: event.id, type: "ticket.created" };

    await bus.publishToQueue("triage.q", payload, event.id);

    expect(mocks.publishWrapper.publish).toHaveBeenCalledWith(
      "",
      "triage.q",
      payload,
      expect.objectContaining({ persistent: true, messageId: event.id })
    );
  });
});

describe("publishInBackground", () => {
  it("runs onConfirmed after RabbitMQ confirms", async () => {
    connectAndGoUp();
    const onConfirmed = vi.fn(() => Promise.resolve());

    bus.publishInBackground(event, onConfirmed);

    await vi.waitFor(() => {
      expect(onConfirmed).toHaveBeenCalledTimes(1);
    });
  });

  it("logs a failed publish instead of throwing, and skips onConfirmed", async () => {
    connectAndGoUp();
    mocks.publishWrapper.publish.mockRejectedValue(new Error("timeout"));
    const onConfirmed = vi.fn(() => Promise.resolve());

    bus.publishInBackground(event, onConfirmed);

    await vi.waitFor(() => {
      expect(console.error).toHaveBeenCalledWith(
        expect.stringContaining("Background publish failed"),
        expect.any(String)
      );
    });
    expect(onConfirmed).not.toHaveBeenCalled();
  });
});

describe("subscribe", () => {
  it("refuses to subscribe before connectRabbitMq is called", async () => {
    await expect(
      bus.subscribe("triage", () => Promise.resolve())
    ).rejects.toThrow("connectRabbitMq() must be called before subscribing");
  });

  it("consumes the triage queue with its own prefetch of 3", async () => {
    connectAndGoUp();

    await bus.subscribe("triage", () => Promise.resolve());

    expect(mocks.subscribeWrapper.consume).toHaveBeenCalledWith(
      "triage.q",
      expect.any(Function),
      { prefetch: 3 }
    );
  });

  it("uses a prefetch of 10 for a queue that doesn't set one", async () => {
    connectAndGoUp();

    await bus.subscribe("assignment", () => Promise.resolve());

    expect(mocks.subscribeWrapper.consume).toHaveBeenCalledWith(
      "assignment.q",
      expect.any(Function),
      { prefetch: 10 }
    );
  });

  it("types the handler with the events bound to the queue", async () => {
    connectAndGoUp();

    await bus.subscribe("triage", (created) => {
      expectTypeOf(created.type).toEqualTypeOf<"ticket.created">();
      return Promise.resolve();
    });
    await bus.subscribe("assignment", (event) => {
      expectTypeOf(event.type).toEqualTypeOf<
        "ticket.triaged" | "ticket.resolved"
      >();
      return Promise.resolve();
    });
  });

  it("gives the handler the parsed event and acks it", async () => {
    connectAndGoUp();
    const handler = vi.fn<(event: TicketEvent) => Promise<void>>(() =>
      Promise.resolve()
    );
    await bus.subscribe("triage", handler);
    const delivered = message(JSON.stringify(event));

    await deliverAndWait(delivered);

    expect(handler).toHaveBeenCalledWith(event);
    expect(mocks.rawChannel.ack).toHaveBeenCalledWith(delivered);
    expect(mocks.rawChannel.reject).not.toHaveBeenCalled();
  });

  it.each([
    ["is not JSON", "not json"],
    ["has an unknown type", JSON.stringify({ ...event, type: "ticket.lost" })],
    [
      "has a type that isn't bound to the queue",
      JSON.stringify(ticketResolved(TICKET_ID, { assigneeId: 7 }))
    ],
    [
      "has invalid data",
      JSON.stringify({ ...event, data: { customerId: "42" } })
    ]
  ])(
    "dead-letters a message that %s without calling the handler",
    async (_case, content) => {
      connectAndGoUp();
      const handler = vi.fn(() => Promise.resolve());
      await bus.subscribe("triage", handler);
      const delivered = message(content);

      await deliverAndWait(delivered);

      expect(handler).not.toHaveBeenCalled();
      expect(mocks.rawChannel.reject).toHaveBeenCalledWith(delivered, false);
    }
  );

  it("waits, then requeues a message whose handler throws", async () => {
    connectAndGoUp();
    await bus.subscribe("triage", () =>
      Promise.reject(new Error("database down"))
    );
    const delivered = message(JSON.stringify(event), {
      "x-delivery-count": 2
    });

    await deliverAndWait(delivered);

    expect(mocks.sleep).toHaveBeenCalledWith(4000);
    expect(mocks.rawChannel.reject).toHaveBeenCalledWith(delivered, true);
    expect(mocks.rawChannel.ack).not.toHaveBeenCalled();
  });

  it.each([
    [undefined, 1000],
    [10, 30000]
  ])(
    "with x-delivery-count %s waits %i ms before requeueing",
    async (deliveryCount, delay) => {
      connectAndGoUp();
      await bus.subscribe("triage", () =>
        Promise.reject(new Error("database down"))
      );
      const headers =
        deliveryCount === undefined
          ? {}
          : { "x-delivery-count": deliveryCount };

      await deliverAndWait(message(JSON.stringify(event), headers));

      expect(mocks.sleep).toHaveBeenCalledWith(delay);
    }
  );

  it("waits 5 s, then nacks without counting a try when PostgreSQL is down", async () => {
    mocks.isPostgresUp.mockResolvedValue(false);
    connectAndGoUp();
    await bus.subscribe("triage", () =>
      Promise.reject(new Error("connection refused"))
    );
    const delivered = message(JSON.stringify(event), {
      "x-delivery-count": 4
    });

    await deliverAndWait(delivered);

    expect(mocks.sleep).toHaveBeenCalledWith(5000);
    expect(mocks.rawChannel.nack).toHaveBeenCalledWith(delivered, false, true);
    expect(mocks.rawChannel.reject).not.toHaveBeenCalled();
  });

  it("logs instead of crashing when the channel is gone before the ack", async () => {
    connectAndGoUp();
    mocks.rawChannel.ack.mockImplementation(() => {
      throw new Error("Channel closed");
    });
    await bus.subscribe("triage", () => Promise.resolve());

    await deliverAndWait(message(JSON.stringify(event)));

    expect(console.error).toHaveBeenCalledWith(
      expect.stringContaining("could not ack/reject"),
      "Channel closed"
    );
  });
});

describe("subscribeDeadLetters", () => {
  async function deadMessageFor(
    headers: Record<string, unknown>
  ): Promise<EventBusModule.DeadMessage | undefined> {
    connectAndGoUp();
    const handler = vi.fn<
      (message: EventBusModule.DeadMessage) => Promise<void>
    >(() => Promise.resolve());
    await bus.subscribeDeadLetters(handler);

    await deliverAndWait(message("not json", headers));

    expect(mocks.subscribeWrapper.consume).toHaveBeenCalledWith(
      "support.dead",
      expect.any(Function),
      { prefetch: 10 }
    );
    expect(mocks.rawChannel.ack).toHaveBeenCalledTimes(1);
    return handler.mock.calls[0]?.[0];
  }

  it("gives the handler the content, messageId, and the queue and reason from x-death", async () => {
    const dead = await deadMessageFor({
      "x-death": [{ queue: "triage.q", reason: "delivery_limit", count: 1 }]
    });

    expect(dead).toEqual({
      content: "not json",
      messageId: event.id,
      queue: "triage.q",
      reason: "delivery_limit"
    });
  });

  it("uses the latest x-death entry", async () => {
    const dead = await deadMessageFor({
      "x-death": [
        { queue: "assignment.q", reason: "rejected", count: 2 },
        { queue: "triage.q", reason: "delivery_limit", count: 1 }
      ]
    });

    expect(dead).toMatchObject({ queue: "assignment.q", reason: "rejected" });
  });

  it("falls back to the x-last-death headers when x-death is missing", async () => {
    const dead = await deadMessageFor({
      "x-last-death-queue": "notifier.q",
      "x-last-death-reason": "delivery_limit"
    });

    expect(dead).toMatchObject({
      queue: "notifier.q",
      reason: "delivery_limit"
    });
  });

  it("uses an unknown queue and rejected when there are no death headers", async () => {
    const dead = await deadMessageFor({});

    expect(dead).toMatchObject({ queue: "unknown", reason: "rejected" });
  });
});

describe("closeRabbitMq", () => {
  it("stops consuming and waits for the message in progress before closing", async () => {
    connectAndGoUp();
    let finishHandler = (): void => undefined;
    await bus.subscribe(
      "triage",
      () =>
        new Promise<void>((resolve) => {
          finishHandler = resolve;
        })
    );
    deliver(message(JSON.stringify(event)));

    const closing = bus.closeRabbitMq();
    await vi.waitFor(() => {
      expect(mocks.subscribeWrapper.cancelAll).toHaveBeenCalled();
    });
    expect(mocks.connection.close).not.toHaveBeenCalled();

    finishHandler();
    await closing;

    expect(mocks.rawChannel.ack).toHaveBeenCalledTimes(1);
    expect(mocks.connection.close).toHaveBeenCalledTimes(1);
    expect(mocks.rawChannel.ack.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.connection.close.mock.invocationCallOrder[0] ?? 0
    );
  });
});
