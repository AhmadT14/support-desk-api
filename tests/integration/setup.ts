import { afterAll, beforeAll, beforeEach, vi } from "vitest";
import { AppDataSource } from "../../src/db/config.js";

vi.mock("../../src/bus/eventBus.js", () => ({
  publishInBackground: vi.fn(),
  isKnownDown: vi.fn(() => true)
}));

beforeAll(async () => {
  await AppDataSource.initialize();
});

beforeEach(async () => {
  await AppDataSource.query(
    `TRUNCATE "ticket_messages", "triage_results", "tickets", "agent_skills", "users" RESTART IDENTITY CASCADE`
  );
});

afterAll(async () => {
  await AppDataSource.destroy();
});
