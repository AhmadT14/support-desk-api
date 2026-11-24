import { beforeEach, describe, expect, it, vi } from "vitest";
import { markProcessed } from "../../../src/db/repositories/processedEventRepository.js";
import { runOnce } from "../../../src/services/idempotencyService.js";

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
vi.mock("../../../src/db/repositories/processedEventRepository.js", () => ({
  markProcessed: vi.fn()
}));

const EVENT_ID = "0b7f2c1e-6a1d-4a5e-9f0a-2c3d4e5f6a7b";

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "info").mockImplementation(() => undefined);

  const processed = new Set<string>();
  vi.mocked(markProcessed).mockImplementation((_manager, consumer, eventId) => {
    const key = `${consumer}:${eventId}`;
    if (processed.has(key)) {
      return Promise.resolve(false);
    }
    processed.add(key);
    return Promise.resolve(true);
  });
});

describe("runOnce", () => {
  it("runs the work in the same transaction as the processed_events insert", async () => {
    const work = vi.fn(() => Promise.resolve());

    const ran = await runOnce("triage", EVENT_ID, work);

    expect(ran).toBe(true);
    expect(transaction).toHaveBeenCalledTimes(1);
    expect(markProcessed).toHaveBeenCalledWith(manager, "triage", EVENT_ID);
    expect(work).toHaveBeenCalledWith(manager);
  });

  it("does the work only once when the same event is delivered twice", async () => {
    const results: string[] = [];
    const work = vi.fn(() => {
      results.push("triage result");
      return Promise.resolve();
    });

    const first = await runOnce("triage", EVENT_ID, work);
    const second = await runOnce("triage", EVENT_ID, work);

    expect(first).toBe(true);
    expect(second).toBe(false);
    expect(work).toHaveBeenCalledTimes(1);
    expect(results).toEqual(["triage result"]);
  });

  it("lets another consumer handle the same event", async () => {
    const work = vi.fn(() => Promise.resolve());

    await runOnce("triage", EVENT_ID, work);
    const ranForNotifier = await runOnce("notifier", EVENT_ID, work);

    expect(ranForNotifier).toBe(true);
    expect(work).toHaveBeenCalledTimes(2);
  });

  it("passes the work's error on, so the transaction rolls back", async () => {
    const work = vi.fn(() =>
      Promise.reject(new Error("database write failed"))
    );

    await expect(runOnce("triage", EVENT_ID, work)).rejects.toThrow(
      "database write failed"
    );
  });
});
