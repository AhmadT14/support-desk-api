import { beforeEach, describe, expect, it, vi } from "vitest";
import { publishToQueue, type RawMessage } from "../../../src/bus/eventBus.js";
import type { DeadLetter } from "../../../src/db/entities/DeadLetter.js";
import {
  findDeadLetterForUpdate,
  findDeadLetters,
  markReplayed,
  saveDeadLetter
} from "../../../src/db/repositories/deadLetterRepository.js";
import {
  AlreadyReplayedError,
  DeadLetterNotFoundError,
  DependencyUnavailable
} from "../../../src/errors/appErrors.js";
import {
  listDeadLetters,
  recordDeadLetter,
  replayDeadLetter
} from "../../../src/services/deadLetterService.js";

const { manager, transaction } = vi.hoisted(() => {
  const manager = { name: "transaction manager" };
  const transaction = vi.fn((run: (transactionManager: unknown) => unknown) =>
    run(manager)
  );

  return { manager, transaction };
});

vi.mock("../../../src/db/config.js", () => ({
  AppDataSource: { transaction }
}));
vi.mock("../../../src/bus/eventBus.js", () => ({
  publishToQueue: vi.fn()
}));
vi.mock("../../../src/db/repositories/deadLetterRepository.js", () => ({
  saveDeadLetter: vi.fn(),
  findDeadLetters: vi.fn(),
  findDeadLetterForUpdate: vi.fn(),
  markReplayed: vi.fn()
}));

const EVENT_ID = "0b7f2c1e-6a1d-4a5e-9f0a-2c3d4e5f6a7b";
const event = {
  id: EVENT_ID,
  type: "ticket.created",
  version: 1,
  occurredAt: "2026-11-19T09:00:00.000Z",
  ticketId: "6c1a9e0e-2f63-4d5b-8a8f-1b2c3d4e5f60",
  data: { customerId: 8, source: "api" }
};

function message(overrides: Partial<RawMessage> = {}): RawMessage {
  return {
    content: JSON.stringify(event),
    messageId: EVENT_ID,
    headers: {
      "x-death": [{ queue: "triage.q", reason: "delivery_limit", count: 1 }]
    },
    ...overrides
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "info").mockImplementation(() => undefined);
});

describe("recordDeadLetter", () => {
  it("saves the event with the queue, reason and count from x-death", async () => {
    await recordDeadLetter(message());

    expect(saveDeadLetter).toHaveBeenCalledWith({
      eventId: EVENT_ID,
      type: "ticket.created",
      queue: "triage.q",
      reason: "delivery_limit",
      count: 1,
      payload: event
    });
  });

  it("uses the latest x-death entry", async () => {
    await recordDeadLetter(
      message({
        headers: {
          "x-death": [
            { queue: "assignment.q", reason: "rejected", count: 2 },
            { queue: "triage.q", reason: "delivery_limit", count: 1 }
          ]
        }
      })
    );

    expect(saveDeadLetter).toHaveBeenCalledWith(
      expect.objectContaining({
        queue: "assignment.q",
        reason: "rejected",
        count: 2
      })
    );
  });

  it("falls back to the x-last-death headers when x-death is missing", async () => {
    await recordDeadLetter(
      message({
        headers: {
          "x-last-death-queue": "notifier.q",
          "x-last-death-reason": "rejected"
        }
      })
    );

    expect(saveDeadLetter).toHaveBeenCalledWith(
      expect.objectContaining({
        queue: "notifier.q",
        reason: "rejected",
        count: 1
      })
    );
  });

  it("saves a body that isn't JSON, using the messageId", async () => {
    await recordDeadLetter(message({ content: "not json" }));

    expect(saveDeadLetter).toHaveBeenCalledWith(
      expect.objectContaining({
        eventId: EVENT_ID,
        type: "unknown",
        payload: { raw: "not json" }
      })
    );
  });

  it("gives a message with no usable id the same id every time", async () => {
    const malformed = message({ content: "{}", messageId: undefined });

    await recordDeadLetter(malformed);
    await recordDeadLetter(malformed);

    const [first, second] = vi
      .mocked(saveDeadLetter)
      .mock.calls.map(([input]) => input.eventId);
    expect(first).toMatch(/^[0-9a-f-]{36}$/);
    expect(second).toBe(first);
  });
});

function buildDeadLetter(overrides: Partial<DeadLetter> = {}): DeadLetter {
  return {
    id: 7,
    eventId: EVENT_ID,
    type: "ticket.created",
    queue: "triage.q",
    reason: "delivery_limit",
    count: 1,
    payload: event,
    createdAt: new Date("2026-11-19T09:05:00.000Z"),
    replayedAt: null,
    ...overrides
  };
}

describe("listDeadLetters", () => {
  it("returns the page of dead letters with the total", async () => {
    vi.mocked(findDeadLetters).mockResolvedValue([[buildDeadLetter()], 1]);

    const result = await listDeadLetters({ page: 2, limit: 10 });

    expect(findDeadLetters).toHaveBeenCalledWith(2, 10);
    expect(result).toEqual({
      items: [buildDeadLetter()],
      page: 2,
      limit: 10,
      total: 1
    });
  });
});

describe("replayDeadLetter", () => {
  it("publishes the payload to the original queue and marks it replayed", async () => {
    const deadLetter = buildDeadLetter();
    const replayedAt = new Date("2026-11-19T10:00:00.000Z");
    vi.mocked(findDeadLetterForUpdate).mockResolvedValue(deadLetter);
    vi.mocked(markReplayed).mockResolvedValue(buildDeadLetter({ replayedAt }));

    const result = await replayDeadLetter(7);

    expect(findDeadLetterForUpdate).toHaveBeenCalledWith(manager, 7);
    expect(publishToQueue).toHaveBeenCalledWith("triage.q", event, EVENT_ID);
    expect(markReplayed).toHaveBeenCalledWith(manager, deadLetter);
    expect(result.replayedAt).toEqual(replayedAt);
  });

  it("throws DeadLetterNotFoundError when there is no such dead letter", async () => {
    vi.mocked(findDeadLetterForUpdate).mockResolvedValue(null);

    await expect(replayDeadLetter(99)).rejects.toBeInstanceOf(
      DeadLetterNotFoundError
    );
    expect(publishToQueue).not.toHaveBeenCalled();
  });

  it("throws AlreadyReplayedError when it was already replayed", async () => {
    vi.mocked(findDeadLetterForUpdate).mockResolvedValue(
      buildDeadLetter({ replayedAt: new Date() })
    );

    await expect(replayDeadLetter(7)).rejects.toBeInstanceOf(
      AlreadyReplayedError
    );
    expect(publishToQueue).not.toHaveBeenCalled();
  });

  it("doesn't mark it replayed when RabbitMQ doesn't confirm", async () => {
    vi.mocked(findDeadLetterForUpdate).mockResolvedValue(buildDeadLetter());
    vi.mocked(publishToQueue).mockRejectedValue(
      new DependencyUnavailable("RabbitMQ did not confirm")
    );

    await expect(replayDeadLetter(7)).rejects.toBeInstanceOf(
      DependencyUnavailable
    );
    expect(markReplayed).not.toHaveBeenCalled();
  });
});
