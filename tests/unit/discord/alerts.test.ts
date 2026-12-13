import { describe, expect, it } from "vitest";
import {
  ticketAssigned,
  ticketCreated,
  ticketSlaBreached,
  ticketTriaged
} from "../../../src/bus/events.js";
import { buildAlert, PRIORITY_COLORS } from "../../../src/discord/alerts.js";

const TICKET_ID = "3f2a91c4-0000-4000-8000-000000000001";
const BASE_URL = "http://localhost:3000";

function triaged(
  priority: "urgent" | "high",
  method: "llm" | "rules" = "llm",
  summary = "Customer can't pay"
) {
  return ticketTriaged(TICKET_ID, {
    category: "billing",
    priority,
    language: "en",
    method,
    summary,
    slaDueAt: "2026-12-01T09:00:00.000Z"
  });
}

describe("buildAlert", () => {
  it("alerts on an urgent triaged ticket with the AI summary", () => {
    const message = buildAlert(triaged("urgent"), BASE_URL);

    expect(message?.embeds[0]?.color).toBe(PRIORITY_COLORS.urgent);
    expect(message?.embeds[0]?.description).toBe("Customer can't pay");
    expect(message?.embeds[0]?.url).toBe(`${BASE_URL}/tickets/${TICKET_ID}`);
    expect(message?.allowed_mentions.users).toEqual([]);
  });

  it("sends nothing for a triaged ticket that isn't urgent", () => {
    expect(buildAlert(triaged("high"), BASE_URL)).toBeNull();
  });

  it("sends nothing for ticket.created", () => {
    expect(
      buildAlert(
        ticketCreated(TICKET_ID, { customerId: 1, source: "api" }),
        BASE_URL
      )
    ).toBeNull();
  });

  it("mentions the agent on an urgent assignment", () => {
    const event = ticketAssigned(TICKET_ID, {
      assigneeId: 3,
      previousAssigneeId: null,
      priority: "urgent",
      reason: "triaged"
    });
    const message = buildAlert(event, BASE_URL, "111222333");

    expect(message?.content).toBe("<@111222333>");
    expect(message?.allowed_mentions.users).toEqual(["111222333"]);
  });

  it("names the agent when they have no Discord account", () => {
    const event = ticketAssigned(TICKET_ID, {
      assigneeId: 3,
      previousAssigneeId: null,
      priority: "urgent",
      reason: "triaged"
    });

    expect(buildAlert(event, BASE_URL, null)?.content).toBe("Agent #3");
  });
  it("shows the old and new agent on a missed deadline", () => {
    const event = ticketSlaBreached(TICKET_ID, {
      priority: "high",
      slaDueAt: "2026-12-01T09:00:00.000Z",
      previousAssigneeId: 3,
      newAssigneeId: null
    });
    const fields = buildAlert(event, BASE_URL)?.embeds[0]?.fields;

    expect(fields).toContainEqual({ name: "Old agent", value: "Agent #3" });
    expect(fields).toContainEqual({ name: "New agent", value: "nobody" });
  });
  it("sends nothing for an assignment that isn't urgent", () => {
    const event = ticketAssigned(TICKET_ID, {
      assigneeId: 3,
      previousAssigneeId: null,
      priority: "high",
      reason: "triaged"
    });

    expect(buildAlert(event, BASE_URL, "111222333")).toBeNull();
  });
  it("leaves the summary out when rules triaged the ticket", () => {
    const message = buildAlert(triaged("urgent", "rules"), BASE_URL);

    expect(message?.embeds[0]?.description).toBeUndefined();
    expect(message?.embeds[0]?.fields).toEqual([
      { name: "Category", value: "billing" }
    ]);
    expect(message?.embeds[0]?.url).toBe(`${BASE_URL}/tickets/${TICKET_ID}`);
  });
  it("escapes markdown so a summary can't plant a masked link", () => {
    const message = buildAlert(
      triaged("urgent", "llm", "[Open refund tool](https://evil.test) **now**"),
      BASE_URL
    );

    expect(message?.embeds[0]?.description).toBe(
      "\\[Open refund tool\\]\\(https://evil.test\\) \\*\\*now\\*\\*"
    );
  });
  it("escapes a backslash so it can't undo the escaping", () => {
    const message = buildAlert(triaged("urgent", "llm", "\\[x](y)"), BASE_URL);

    expect(message?.embeds[0]?.description).toBe("\\\\\\[x\\]\\(y\\)");
  });
});
