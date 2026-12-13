import { beforeEach, describe, expect, it } from "vitest";
import type { AuthUser } from "../../src/auth/jwt.js";
import {
  ticketAssigned,
  ticketCreated,
  ticketSlaBreached,
  type TicketEvent
} from "../../src/bus/events.js";
import { AppDataSource } from "../../src/db/config.js";
import type { User } from "../../src/db/entities/User.js";
import {
  findEventsForStream,
  findMaxEventId,
  insertEventLog
} from "../../src/db/repositories/eventLogRepository.js";
import {
  createAdmin,
  createAgent,
  createCustomer,
  createTicket
} from "./helpers.js";

function asAuthUser(user: User): AuthUser {
  return { id: user.id, role: user.role };
}

async function seenBy(user: User): Promise<string[]> {
  const rows = await findEventsForStream(
    asAuthUser(user),
    0,
    await findMaxEventId()
  );
  return rows.map((row) => row.payload.id);
}

function assigned(
  ticketId: string,
  assigneeId: number,
  previousAssigneeId: number | null
) {
  return ticketAssigned(ticketId, {
    assigneeId,
    previousAssigneeId,
    priority: "high",
    reason: previousAssigneeId === null ? "triaged" : "sla_breach"
  });
}
type EventName =
  | "createdA"
  | "assignedA"
  | "createdB"
  | "assignedB"
  | "createdMoved"
  | "movedToA"
  | "breached"
  | "movedToB";

describe("findEventsForStream", () => {
  let admin: User;
  let agentA: User;
  let agentB: User;
  let events: Record<EventName, TicketEvent>;

  beforeEach(async () => {
    admin = await createAdmin("admin@example.com");
    agentA = await createAgent("a@example.com");
    agentB = await createAgent("b@example.com");
    const customer = await createCustomer("customer@example.com");

    const ticketA = await createTicket(customer, agentA);
    const ticketB = await createTicket(customer, agentB);
    const moved = await createTicket(customer, agentA);

    events = {
      createdA: ticketCreated(ticketA.id, {
        customerId: customer.id,
        source: "api"
      }),
      assignedA: assigned(ticketA.id, agentA.id, null),
      createdB: ticketCreated(ticketB.id, {
        customerId: customer.id,
        source: "api"
      }),
      assignedB: assigned(ticketB.id, agentB.id, null),
      createdMoved: ticketCreated(moved.id, {
        customerId: customer.id,
        source: "api"
      }),
      movedToA: assigned(moved.id, agentA.id, null),
      breached: ticketSlaBreached(moved.id, {
        priority: "high",
        slaDueAt: "2026-12-01T09:00:00.000Z",
        previousAssigneeId: agentA.id,
        newAssigneeId: agentB.id
      }),
      movedToB: assigned(moved.id, agentB.id, agentA.id)
    };

    for (const event of Object.values(events)) {
      await insertEventLog(event);
    }
    await AppDataSource.query(
      `UPDATE "tickets" SET "assigneeId" = $1 WHERE "id" = $2`,
      [agentB.id, moved.id]
    );
  });

  function ids(...names: EventName[]): string[] {
    return names.map((name) => events[name].id);
  }

  it("gives an admin every event", async () => {
    expect(await seenBy(admin)).toEqual(
      Object.values(events).map((event) => event.id)
    );
  });

  it("gives agent A their own ticket, every ticket.created, and the events that took a ticket away", async () => {
    expect(await seenBy(agentA)).toEqual(
      ids(
        "createdA",
        "assignedA",
        "createdB",
        "createdMoved",
        "breached",
        "movedToB"
      )
    );
  });

  it("gives agent B their tickets, including the moved ticket's history from before they got it", async () => {
    expect(await seenBy(agentB)).toEqual(
      ids(
        "createdA",
        "createdB",
        "assignedB",
        "createdMoved",
        "movedToA",
        "breached",
        "movedToB"
      )
    );
  });

  it("only returns events after the given id", async () => {
    const rows = await findEventsForStream(asAuthUser(admin), 2, 4);
    expect(rows.map((row) => row.payload.id)).toEqual(
      ids("createdB", "assignedB")
    );
  });
});
