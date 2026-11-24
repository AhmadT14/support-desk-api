import { randomUUID } from "node:crypto";
import type { EntityManager } from "typeorm";
import { describe, expect, it } from "vitest";
import { AppDataSource } from "../../src/db/config.js";
import { EventLog } from "../../src/db/entities/EventLog.js";
import { ProcessedEvent } from "../../src/db/entities/ProcessedEvent.js";
import { runOnce } from "../../src/services/idempotencyService.js";

const EVENT_ID = randomUUID();
const TICKET_ID = randomUUID();

async function saveResult(manager: EntityManager): Promise<void> {
  await manager.insert(EventLog, {
    eventId: randomUUID(),
    type: "ticket.created",
    ticketId: TICKET_ID,
    payload: {}
  });
}

function countResults(): Promise<number> {
  return AppDataSource.getRepository(EventLog).count();
}

function countProcessed(): Promise<number> {
  return AppDataSource.getRepository(ProcessedEvent).count();
}

describe("runOnce against PostgreSQL", () => {
  it("saves one result when the same event is delivered twice", async () => {
    const first = await runOnce("triage", EVENT_ID, saveResult);
    const second = await runOnce("triage", EVENT_ID, saveResult);

    expect([first, second]).toEqual([true, false]);
    expect(await countResults()).toBe(1);
    expect(await countProcessed()).toBe(1);
  });

  it("saves one result when the same event is delivered twice at the same time", async () => {
    const results = await Promise.all([
      runOnce("triage", EVENT_ID, saveResult),
      runOnce("triage", EVENT_ID, saveResult)
    ]);

    expect(results.sort()).toEqual([false, true]);
    expect(await countResults()).toBe(1);
    expect(await countProcessed()).toBe(1);
  });

  it("rolls back the processed_events row when the work fails, so a redelivery runs it", async () => {
    const failing = async (manager: EntityManager) => {
      await saveResult(manager);
      throw new Error("crash before ack");
    };

    await expect(runOnce("triage", EVENT_ID, failing)).rejects.toThrow(
      "crash before ack"
    );
    expect(await countResults()).toBe(0);
    expect(await countProcessed()).toBe(0);

    await expect(runOnce("triage", EVENT_ID, saveResult)).resolves.toBe(true);
    expect(await countResults()).toBe(1);
  });

  it("lets each consumer handle the same event once", async () => {
    await runOnce("triage", EVENT_ID, saveResult);
    await runOnce("assignment", EVENT_ID, saveResult);

    expect(await countResults()).toBe(2);
    expect(await countProcessed()).toBe(2);
  });
});
