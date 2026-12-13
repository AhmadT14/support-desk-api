import { describe, expect, it, vi } from "vitest";
import { ticketAssigned, ticketTriaged } from "../../../src/bus/events.js";
import { FOLLOW_UP_MESSAGE } from "../../../src/discord/followUp.js";
import { DiscordRejectedError } from "../../../src/errors/appErrors.js";
import {
  createNotifier,
  type FollowUpTicket,
  type NotifierDeps
} from "../../../src/services/notifierService.js";

const TICKET_ID = "3f2a91c4-0000-4000-8000-000000000001";
const NOW = new Date("2026-12-01T09:00:00.000Z");
const WEBHOOK = "https://discord.test/alerts";

function discordTicket(minutesAgo: number): FollowUpTicket {
  return {
    source: "discord",
    discordToken: "token-123",
    createdAt: new Date(NOW.getTime() - minutesAgo * 60_000)
  };
}

function setup(overrides: Partial<NotifierDeps> = {}) {
  const deps: NotifierDeps = {
    send: vi.fn().mockResolvedValue(undefined),
    findDiscordUserId: vi.fn().mockResolvedValue("111222333"),
    findFollowUpTicket: vi.fn().mockResolvedValue(discordTicket(1)),
    clock: () => NOW,
    alertsWebhookUrl: WEBHOOK,
    publicBaseUrl: "http://localhost:3000",
    discordAppId: "app-1",
    ...overrides
  };
  return { deps, notifier: createNotifier(deps) };
}

function assigned(priority: "urgent" | "high" = "urgent") {
  return ticketAssigned(TICKET_ID, {
    assigneeId: 3,
    previousAssigneeId: null,
    priority,
    reason: "triaged"
  });
}

describe("sendStaffAlert", () => {
  it("posts an urgent assignment and mentions the agent", async () => {
    const { deps, notifier } = setup();

    await notifier.sendStaffAlert(assigned());

    expect(deps.findDiscordUserId).toHaveBeenCalledWith(3);
    expect(deps.send).toHaveBeenCalledWith(
      WEBHOOK,
      expect.objectContaining({ content: "<@111222333>" })
    );
  });

  it("sends nothing when no webhook is set", async () => {
    const { deps, notifier } = setup({ alertsWebhookUrl: undefined });

    await notifier.sendStaffAlert(assigned());

    expect(deps.send).not.toHaveBeenCalled();
  });

  it("sends nothing for an event that needs no alert", async () => {
    const { deps, notifier } = setup();

    await notifier.sendStaffAlert(assigned("high"));

    expect(deps.send).not.toHaveBeenCalled();
  });

  it("does not look up a Discord id for other event types", async () => {
    const { deps, notifier } = setup();

    await notifier.sendStaffAlert(
      ticketTriaged(TICKET_ID, {
        category: "billing",
        priority: "urgent",
        language: "en",
        method: "llm",
        summary: "Customer can't pay",
        slaDueAt: "2026-12-01T10:00:00.000Z"
      })
    );

    expect(deps.findDiscordUserId).not.toHaveBeenCalled();
    expect(deps.send).toHaveBeenCalledOnce();
  });
});

describe("sendFollowUp", () => {
  it("tells a Discord customer an agent is on it", async () => {
    const { deps, notifier } = setup();

    await notifier.sendFollowUp(assigned("high"));

    expect(deps.send).toHaveBeenCalledWith(
      "https://discord.com/api/v10/webhooks/app-1/token-123",
      expect.objectContaining({ content: FOLLOW_UP_MESSAGE })
    );
  });

  it("skips an API ticket", async () => {
    const { deps, notifier } = setup({
      findFollowUpTicket: vi.fn().mockResolvedValue({
        source: "api",
        discordToken: null,
        createdAt: NOW
      })
    });

    await notifier.sendFollowUp(assigned());

    expect(deps.send).not.toHaveBeenCalled();
  });

  it("skips when the token is about to expire", async () => {
    const { deps, notifier } = setup({
      findFollowUpTicket: vi.fn().mockResolvedValue(discordTicket(14.5))
    });

    await notifier.sendFollowUp(assigned());

    expect(deps.send).not.toHaveBeenCalled();
  });

  it("sends nothing for events other than ticket.assigned", async () => {
    const { deps, notifier } = setup();

    await notifier.sendFollowUp(
      ticketTriaged(TICKET_ID, {
        category: "billing",
        priority: "low",
        language: "en",
        method: "llm",
        summary: "x",
        slaDueAt: "2026-12-01T10:00:00.000Z"
      })
    );

    expect(deps.findFollowUpTicket).not.toHaveBeenCalled();
  });

  it.each([401, 404])("swallows a %i (token expired)", async (status) => {
    const { notifier } = setup({
      send: vi.fn().mockRejectedValue(new DiscordRejectedError(status))
    });

    await expect(notifier.sendFollowUp(assigned())).resolves.toBeUndefined();
  });

  it("rethrows any other rejection so the message is retried", async () => {
    const { notifier } = setup({
      send: vi.fn().mockRejectedValue(new DiscordRejectedError(403))
    });

    await expect(notifier.sendFollowUp(assigned())).rejects.toBeInstanceOf(
      DiscordRejectedError
    );
  });
});
