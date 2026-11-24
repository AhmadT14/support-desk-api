import type { ConsumeMessage } from "amqplib";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type * as EventBusModule from "../../../src/bus/eventBus.js";
import { ticketCreated, type TicketEvent } from "../../../src/bus/events.js";

const mocks = vi.hoisted(() => {
  const listeners = new Map<string, (payload: unknown) => void>();
  const consumers: ((message: unknown) => void)[] = [];
  const rawChannel = { ack: vi.fn(), reject: vi.fn() };
  const publishWrapper = { publish: vi.fn(), close: vi.fn() };
  const subscribeWrapper = {
    consume: vi.fn(),
    cancelAll: vi.fn(),
    close: vi.fn()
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
    sleep: vi.fn()
  };
});

vi.mock("amqp-connection-manager", () => ({
  default: { connect: mocks.connect }
}));
vi.mock("node:timers/promises", () => ({ setTimeout: mocks.sleep }));
vi.mock("../../../src/bus/topology.js", () => ({
  assertTopology: vi.fn(() => Promise.resolve()),
  EVENTS_EXCHANGE: "support.events"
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
      bus.subscribe("triage", "triage.q", () => Promise.resolve())
    ).rejects.toThrow("connectRabbitMq() must be called before subscribing");
  });

  it("consumes the queue with a prefetch of 10", async () => {
    connectAndGoUp();

    await bus.subscribe("triage", "triage.q", () => Promise.resolve());

    expect(mocks.subscribeWrapper.consume).toHaveBeenCalledWith(
      "triage.q",
      expect.any(Function),
      { prefetch: 10 }
    );
  });

  it("gives the handler the parsed event and acks it", async () => {
    connectAndGoUp();
    const handler = vi.fn<(event: TicketEvent) => Promise<void>>(() =>
      Promise.resolve()
    );
    await bus.subscribe("triage", "triage.q", handler);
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
      "has invalid data",
      JSON.stringify({ ...event, data: { customerId: "42" } })
    ]
  ])(
    "dead-letters a message that %s without calling the handler",
    async (_case, content) => {
      connectAndGoUp();
      const handler = vi.fn(() => Promise.resolve());
      await bus.subscribe("triage", "triage.q", handler);
      const delivered = message(content);

      await deliverAndWait(delivered);

      expect(handler).not.toHaveBeenCalled();
      expect(mocks.rawChannel.reject).toHaveBeenCalledWith(delivered, false);
    }
  );

  it("waits, then requeues a message whose handler throws", async () => {
    connectAndGoUp();
    await bus.subscribe("triage", "triage.q", () =>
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
      await bus.subscribe("triage", "triage.q", () =>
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

  it("logs instead of crashing when the channel is gone before the ack", async () => {
    connectAndGoUp();
    mocks.rawChannel.ack.mockImplementation(() => {
      throw new Error("Channel closed");
    });
    await bus.subscribe("triage", "triage.q", () => Promise.resolve());

    await deliverAndWait(message(JSON.stringify(event)));

    expect(console.error).toHaveBeenCalledWith(
      expect.stringContaining("could not ack/reject"),
      "Channel closed"
    );
  });
});

describe("subscribeRaw", () => {
  it("gives the handler the raw content, messageId and headers", async () => {
    connectAndGoUp();
    const handler = vi.fn<
      (message: EventBusModule.RawMessage) => Promise<void>
    >(() => Promise.resolve());
    await bus.subscribeRaw("dead-letters", "support.dead", handler);
    const headers = { "x-last-death-queue": "triage.q" };

    await deliverAndWait(message("not json", headers));

    expect(handler).toHaveBeenCalledWith({
      content: "not json",
      messageId: event.id,
      headers
    });
    expect(mocks.rawChannel.ack).toHaveBeenCalledTimes(1);
  });
});

describe("closeRabbitMq", () => {
  it("stops consuming and waits for the message in progress before closing", async () => {
    connectAndGoUp();
    let finishHandler = (): void => undefined;
    await bus.subscribe(
      "triage",
      "triage.q",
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
