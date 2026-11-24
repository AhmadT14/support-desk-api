import { describe, expect, it } from "vitest";
import {
  TicketCreated,
  ticketAssigned,
  ticketCreated
} from "../../../src/bus/events.js";

const TICKET_ID = "3a7e4b11-2c5d-4e6f-8a9b-0c1d2e3f4a5b";
const OTHER_TICKET_ID = "5c9d7e22-4b3a-4f1e-9d8c-7b6a5f4e3d2c";
const NOW = new Date("2026-11-19T10:15:00.000Z");

describe("ticketCreated", () => {
  it("builds the event envelope", () => {
    const event = ticketCreated(
      TICKET_ID,
      { customerId: 42, source: "api" },
      NOW
    );

    expect(event).toEqual({
      id: expect.any(String) as string,
      type: "ticket.created",
      version: 1,
      occurredAt: "2026-11-19T10:15:00.000Z",
      ticketId: TICKET_ID,
      data: { customerId: 42, source: "api" }
    });
  });

  it("gives the same ticket the same event id every time", () => {
    const first = ticketCreated(TICKET_ID, { customerId: 42, source: "api" });
    const second = ticketCreated(TICKET_ID, {
      customerId: 42,
      source: "discord"
    });

    expect(second.id).toBe(first.id);
  });

  it("gives different tickets different event ids", () => {
    const first = ticketCreated(TICKET_ID, { customerId: 42, source: "api" });
    const second = ticketCreated(OTHER_TICKET_ID, {
      customerId: 42,
      source: "api"
    });

    expect(second.id).not.toBe(first.id);
  });
});

describe("ticketAssigned", () => {
  it("gives each assignee of the same ticket a different event id", () => {
    const data = {
      previousAssigneeId: null,
      priority: "normal" as const,
      reason: "triaged" as const
    };

    const toFirstAgent = ticketAssigned(TICKET_ID, { ...data, assigneeId: 1 });
    const toSecondAgent = ticketAssigned(TICKET_ID, { ...data, assigneeId: 2 });

    expect(toSecondAgent.id).not.toBe(toFirstAgent.id);
  });
});

describe("event schemas", () => {
  const event = ticketCreated(TICKET_ID, { customerId: 42, source: "api" });

  it("rejects unknown fields when publishing", () => {
    const withExtraField = {
      ...event,
      data: { ...event.data, note: "added later" }
    };

    expect(TicketCreated.publish.safeParse(withExtraField).success).toBe(false);
  });

  it("accepts unknown fields when consuming", () => {
    const withExtraField = {
      ...event,
      data: { ...event.data, note: "added later" }
    };

    expect(TicketCreated.consume.safeParse(withExtraField).success).toBe(true);
  });
});
