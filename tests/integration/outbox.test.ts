import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { publish } from "../../src/bus/eventBus.js";
import { ticketResolved } from "../../src/bus/events.js";
import { AppDataSource } from "../../src/db/config.js";
import { Outbox } from "../../src/db/entities/Outbox.js";
import {
  addToOutbox,
  lockUnpublished
} from "../../src/db/repositories/outboxRepository.js";
import {
  relayOutbox,
  type RelayResult
} from "../../src/services/outboxService.js";
import { deleteOldPublishedOutbox } from "../../src/services/outboxCleanupService.js";
import { waitForLockWaiters } from "./helpers.js";

async function addEvents(count: number): Promise<string[]> {
  const ids: string[] = [];
  for (let i = 0; i < count; i++) {
    const event = ticketResolved(randomUUID(), { assigneeId: 1 });
    await addToOutbox(AppDataSource.manager, event);
    ids.push(event.id);
  }
  return ids;
}

function publishedIds(): string[] {
  return vi.mocked(publish).mock.calls.map(([event]) => event.id);
}

async function unpublishedIds(): Promise<string[]> {
  const rows = await AppDataSource.getRepository(Outbox).find({
    order: { id: "ASC" }
  });
  return rows
    .filter((row) => row.publishedAt === null)
    .map((row) => row.eventId);
}

beforeEach(() => {
  vi.mocked(publish).mockReset();
  vi.mocked(publish).mockResolvedValue(undefined);
});

describe("outbox relay", () => {
  it("publishes rows in id order and marks them published", async () => {
    const ids = await addEvents(3);

    expect(await relayOutbox()).toEqual({ published: 3, failed: false });

    expect(publishedIds()).toEqual(ids);
    expect(await unpublishedIds()).toEqual([]);
  });

  it("stops at a failed publish and sends the rest in order next time", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const ids = await addEvents(3);
    vi.mocked(publish)
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error("broker down"));

    expect(await relayOutbox()).toEqual({ published: 1, failed: true });
    expect(publishedIds()).toEqual([ids[0], ids[1]]);
    expect(await unpublishedIds()).toEqual([ids[1], ids[2]]);

    vi.mocked(publish).mockClear();
    expect(await relayOutbox()).toEqual({ published: 2, failed: false });
    expect(publishedIds()).toEqual([ids[1], ids[2]]);
    expect(await unpublishedIds()).toEqual([]);
  });

  it("a second relay waits for the first, then sends in order", async () => {
    const ids = await addEvents(3);

    let running!: Promise<RelayResult>;
    await AppDataSource.transaction(async (manager) => {
      await lockUnpublished(manager, 2);
      running = relayOutbox();
      await waitForLockWaiters(1);

      expect(publishedIds()).toEqual([]);
    });

    expect(await running).toEqual({ published: 3, failed: false });
    expect(publishedIds()).toEqual(ids);
    expect(await unpublishedIds()).toEqual([]);
  });
});

describe("outbox cleanup", () => {
  it("deletes rows published before the window and keeps the rest", async () => {
    const [old, recent, pending] = await addEvents(3);
    const now = new Date();
    const day = 24 * 60 * 60 * 1000;
    const repository = AppDataSource.getRepository(Outbox);
    await repository.update(
      { eventId: old },
      { publishedAt: new Date(now.getTime() - 8 * day) }
    );
    await repository.update(
      { eventId: recent },
      { publishedAt: new Date(now.getTime() - day) }
    );

    expect(await deleteOldPublishedOutbox(now)).toBe(1);

    const left = await repository.find({ order: { id: "ASC" } });
    expect(left.map((row) => row.eventId)).toEqual([recent, pending]);
  });
});
