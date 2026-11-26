import { randomUUID } from "node:crypto";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { publishToQueue } from "../../src/bus/eventBus.js";
import { createApp } from "../../src/createApp.js";
import { AppDataSource } from "../../src/db/config.js";
import { DeadLetter } from "../../src/db/entities/DeadLetter.js";
import { saveDeadLetter } from "../../src/db/repositories/deadLetterRepository.js";
import type { User } from "../../src/db/entities/User.js";
import { DependencyUnavailable } from "../../src/errors/appErrors.js";
import { bearer, createAdmin, createAgent, createCustomer } from "./helpers.js";

const app = createApp();

let admin: User;
let agent: User;
let customer: User;

beforeEach(async () => {
  vi.mocked(publishToQueue).mockReset();
  vi.mocked(publishToQueue).mockResolvedValue(undefined);
  admin = await createAdmin("admin@example.com");
  agent = await createAgent("agent@example.com");
  customer = await createCustomer("customer@example.com");
});

function createDeadLetter(
  overrides: { createdAt?: Date; replayedAt?: Date } = {}
): Promise<DeadLetter> {
  const eventId = randomUUID();
  return AppDataSource.getRepository(DeadLetter).save({
    eventId,
    type: "ticket.created",
    queue: "triage.q",
    reason: "delivery_limit" as const,
    count: 1,
    payload: { id: eventId },
    ...overrides
  });
}

function list(user: User, query = "") {
  return request(app)
    .get(`/admin/dead-letters${query}`)
    .set("Authorization", bearer(user));
}

function replay(user: User, id: number | string) {
  return request(app)
    .post(`/admin/dead-letters/${String(id)}/replay`)
    .set("Authorization", bearer(user));
}

async function replayedAt(id: number): Promise<Date | null> {
  const deadLetter = await AppDataSource.getRepository(
    DeadLetter
  ).findOneByOrFail({ id });
  return deadLetter.replayedAt;
}

describe("GET /admin/dead-letters", () => {
  it("returns 401 without a token", async () => {
    const response = await request(app).get("/admin/dead-letters");

    expect(response.status).toBe(401);
    expect(response.body).toMatchObject({ error: { code: "UNAUTHORIZED" } });
  });

  it("returns 403 to a customer and to an agent", async () => {
    for (const user of [customer, agent]) {
      const response = await list(user);

      expect(response.status).toBe(403);
      expect(response.body).toMatchObject({ error: { code: "FORBIDDEN" } });
    }
  });

  it("lists the dead letters newest first, one page at a time", async () => {
    const oldest = await createDeadLetter({
      createdAt: new Date("2026-01-01T10:00:00Z")
    });
    const newest = await createDeadLetter({
      createdAt: new Date("2026-01-03T10:00:00Z")
    });
    const middle = await createDeadLetter({
      createdAt: new Date("2026-01-02T10:00:00Z")
    });

    const first = await list(admin, "?page=1&limit=2");
    const second = await list(admin, "?page=2&limit=2");

    expect(first.status).toBe(200);
    expect(first.body).toMatchObject({
      items: [
        { id: newest.id, queue: "triage.q", reason: "delivery_limit" },
        { id: middle.id }
      ],
      page: 1,
      limit: 2,
      total: 3
    });
    expect(second.status).toBe(200);
    expect(second.body).toMatchObject({
      items: [{ id: oldest.id }],
      page: 2,
      total: 3
    });
  });

  it("returns 400 for a limit over 100", async () => {
    const response = await list(admin, "?limit=101");

    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({
      error: { code: "VALIDATION_ERROR" }
    });
  });
});

describe("POST /admin/dead-letters/:id/replay", () => {
  it("returns 401 without a token and publishes nothing", async () => {
    const deadLetter = await createDeadLetter();

    const response = await request(app).post(
      `/admin/dead-letters/${String(deadLetter.id)}/replay`
    );

    expect(response.status).toBe(401);
    expect(publishToQueue).not.toHaveBeenCalled();
    expect(await replayedAt(deadLetter.id)).toBeNull();
  });

  it("returns 403 to a customer and to an agent, and publishes nothing", async () => {
    const deadLetter = await createDeadLetter();

    for (const user of [customer, agent]) {
      const response = await replay(user, deadLetter.id);

      expect(response.status).toBe(403);
    }
    expect(publishToQueue).not.toHaveBeenCalled();
    expect(await replayedAt(deadLetter.id)).toBeNull();
  });

  it("publishes to the original queue and marks it replayed", async () => {
    const deadLetter = await createDeadLetter();

    const response = await replay(admin, deadLetter.id);

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      id: deadLetter.id,
      replayedAt: expect.any(String) as string
    });
    expect(publishToQueue).toHaveBeenCalledExactlyOnceWith(
      "triage.q",
      deadLetter.payload,
      deadLetter.eventId
    );
    expect(await replayedAt(deadLetter.id)).toBeInstanceOf(Date);
  });

  it("returns 409 when it was already replayed", async () => {
    const deadLetter = await createDeadLetter({ replayedAt: new Date() });

    const response = await replay(admin, deadLetter.id);

    expect(response.status).toBe(409);
    expect(response.body).toMatchObject({
      error: { code: "ALREADY_REPLAYED" }
    });
    expect(publishToQueue).not.toHaveBeenCalled();
  });

  it("publishes once when two replays arrive at the same time", async () => {
    let releasePublish = (): void => undefined;
    const publishGate = new Promise<void>((resolve) => {
      releasePublish = resolve;
    });
    vi.mocked(publishToQueue).mockImplementation(() => publishGate);
    const deadLetter = await createDeadLetter();

    const bothReplays = Promise.all([
      replay(admin, deadLetter.id),
      replay(admin, deadLetter.id)
    ]);

    await vi.waitFor(
      async () => {
        const publishes = vi.mocked(publishToQueue).mock.calls.length;
        const [row] = await AppDataSource.query<{ waiting: number }[]>(
          `SELECT count(*)::int AS waiting FROM pg_stat_activity
           WHERE datname = current_database() AND wait_event_type = 'Lock'`
        );
        const waiting = row?.waiting ?? 0;
        expect(publishes === 2 || (publishes === 1 && waiting > 0)).toBe(true);
      },
      { timeout: 5000 }
    );
    releasePublish();
    const responses = await bothReplays;

    expect(responses.map((response) => response.status).sort()).toEqual([
      200, 409
    ]);
    expect(publishToQueue).toHaveBeenCalledOnce();
  });

  it("returns 503 and doesn't mark it replayed when RabbitMQ is down", async () => {
    vi.mocked(publishToQueue).mockRejectedValue(new DependencyUnavailable());
    const deadLetter = await createDeadLetter();

    const response = await replay(admin, deadLetter.id);

    expect(response.status).toBe(503);
    expect(response.body).toMatchObject({
      error: { code: "DEPENDENCY_UNAVAILABLE" }
    });
    expect(await replayedAt(deadLetter.id)).toBeNull();
  });

  it("returns 404 for an unknown id", async () => {
    const response = await replay(admin, 999);

    expect(response.status).toBe(404);
    expect(response.body).toMatchObject({
      error: { code: "DEAD_LETTER_NOT_FOUND" }
    });
  });

  it("returns 400 for an id that isn't a number", async () => {
    const response = await replay(admin, "abc");

    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({
      error: { code: "VALIDATION_ERROR" }
    });
  });
});

describe("saveDeadLetter", () => {
  const eventId = randomUUID();
  const death = {
    eventId,
    type: "ticket.created",
    queue: "triage.q",
    reason: "delivery_limit" as const,
    payload: { id: eventId }
  };

  async function saved(): Promise<DeadLetter> {
    return AppDataSource.getRepository(DeadLetter).findOneByOrFail({
      eventId
    });
  }

  it("counts each death after a replay, but not a redelivery of the same death", async () => {
    await saveDeadLetter(death);
    expect((await saved()).count).toBe(1);

    await saveDeadLetter(death);
    expect((await saved()).count).toBe(1);

    const first = await saved();
    expect((await replay(admin, first.id)).status).toBe(200);
    await saveDeadLetter(death);

    const second = await saved();
    expect(second.count).toBe(2);
    expect(second.replayedAt).toBeNull();
    expect(
      await AppDataSource.getRepository(DeadLetter).countBy({ eventId })
    ).toBe(1);

    await saveDeadLetter(death);
    expect((await saved()).count).toBe(2);

    expect((await replay(admin, second.id)).status).toBe(200);
    await saveDeadLetter(death);
    expect((await saved()).count).toBe(3);
  });
});
