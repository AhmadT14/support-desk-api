import { afterAll, beforeAll, beforeEach, vi } from "vitest";
import { AppDataSource } from "../../src/db/config.js";

vi.mock("../../src/bus/eventBus.js", () => ({
  publish: vi.fn(() => Promise.resolve()),
  publishInBackground: vi.fn(),
  publishToQueue: vi.fn(() => Promise.resolve()),
  isKnownDown: vi.fn(() => true),
  errorMessage: (error: unknown) =>
    error instanceof Error ? error.message : String(error)
}));

beforeAll(async () => {
  await AppDataSource.initialize();
});

beforeEach(async () => {
  await AppDataSource.query(
    `TRUNCATE "ticket_messages", "triage_results", "tickets", "agent_skills", "users", "processed_events", "event_log", "dead_letters" RESTART IDENTITY CASCADE`
  );
});

afterAll(async () => {
  await AppDataSource.destroy();
});
