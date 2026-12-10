import { describe, expect, it } from "vitest";
import {
  canFollowUp,
  FOLLOW_UP_MESSAGE,
  followUpMessage,
  followUpUrl
} from "../../../src/discord/followUp.js";

const CREATED_AT = new Date("2026-12-01T10:00:00.000Z");

function minutesLater(minutes: number): Date {
  return new Date(CREATED_AT.getTime() + minutes * 60 * 1000);
}

const discordTicket = {
  source: "discord" as const,
  discordToken: "token-abc",
  createdAt: CREATED_AT
};

describe("canFollowUp", () => {
  it("sends when the ticket is assigned within 15 minutes", () => {
    expect(canFollowUp(discordTicket, minutesLater(5))).toBe(true);
  });

  it("skips when the ticket is assigned after 15 minutes", () => {
    expect(canFollowUp(discordTicket, minutesLater(20))).toBe(false);
  });
  it("skips a ticket whose token was already cleared", () => {
    expect(
      canFollowUp({ ...discordTicket, discordToken: null }, minutesLater(1))
    ).toBe(false);
  });
  it("stops 30 seconds early, at 14 min 30 s", () => {
    expect(canFollowUp(discordTicket, minutesLater(14.4))).toBe(true);
    expect(canFollowUp(discordTicket, minutesLater(14.5))).toBe(false);
  });

  it("never sends for a ticket created through the API", () => {
    expect(
      canFollowUp({ ...discordTicket, source: "api" }, minutesLater(1))
    ).toBe(false);
  });
});
describe("follow-up message", () => {
  it("is private to the customer and can't ping anyone", () => {
    const message = followUpMessage();

    expect(message.content).toBe(FOLLOW_UP_MESSAGE);
    expect(message.flags).toBe(64);
    expect(message.allowed_mentions.users).toEqual([]);
  });

  it("goes to the interaction's webhook URL", () => {
    expect(followUpUrl("app-1", "token-abc")).toBe(
      "https://discord.com/api/v10/webhooks/app-1/token-abc"
    );
  });
});
