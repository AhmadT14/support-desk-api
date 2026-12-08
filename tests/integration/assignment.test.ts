import { beforeEach, describe, expect, it, vi } from "vitest";
import { publish } from "../../src/bus/eventBus.js";
import { AppDataSource } from "../../src/db/config.js";
import { Ticket } from "../../src/db/entities/Ticket.js";
import { User } from "../../src/db/entities/User.js";
import { findWaitingTicketsForAgent } from "../../src/db/repositories/assignmentRepository.js";
import {
  assignTicket,
  assignWaitingTickets
} from "../../src/services/assignmentService.js";
import {
  createCustomer,
  createSkilledAgent,
  createTriagedTicket,
  fillAgent,
  setCreatedAgo,
  ticketStatus
} from "./helpers.js";
import { OutBox } from "../../src/db/entities/OutBox.js";

let customer: User;

async function assigneeOf(ticketId: string): Promise<number | null> {
  const ticket = await AppDataSource.getRepository(Ticket).findOneByOrFail({
    id: ticketId
  });
  return ticket.assigneeId;
}

async function setLastAssignedAgo(agent: User, minutes: number): Promise<void> {
  await AppDataSource.getRepository(User).update(agent.id, {
    lastAssignedAt: new Date(Date.now() - minutes * 60 * 1000)
  });
}

beforeEach(async () => {
  vi.mocked(publish).mockClear();
  customer = await createCustomer("customer@example.com");
});

describe("assignTicket", () => {
  it("picks the agent with the ticket's category and language", async () => {
    await createSkilledAgent("ar@example.com", [
      { category: "billing", language: "ar" }
    ]);

    const english = await createSkilledAgent("en@example.com", [
      { category: "billing", language: "en" }
    ]);

    const ticket = await createTriagedTicket(customer, {
      category: "billing",
      language: "en"
    });

    const result = await assignTicket(ticket.id, "triaged");

    expect(result).toMatchObject({ kind: "assigned", agentId: english.id });
    expect(await assigneeOf(ticket.id)).toBe(english.id);
    expect(await ticketStatus(ticket.id)).toBe("assigned");
  });

  it("leaves the ticket triaged when nobody speaks its language", async () => {
    await createSkilledAgent("ar@example.com", [
      { category: "billing", language: "ar" }
    ]);
    const ticket = await createTriagedTicket(customer, {
      category: "billing",
      language: "en"
    });

    expect(await assignTicket(ticket.id, "triaged")).toEqual({
      kind: "no_agent"
    });
    expect(await ticketStatus(ticket.id)).toBe("triaged");
  });

  it("leaves the ticket triaged when nobody has the skill", async () => {
    await createSkilledAgent("bug@example.com", [
      { category: "bug", language: "en" }
    ]);
    const ticket = await createTriagedTicket(customer, { category: "billing" });

    expect(await assignTicket(ticket.id, "triaged")).toEqual({
      kind: "no_agent"
    });
    expect(await ticketStatus(ticket.id)).toBe("triaged");
  });

  it("skips an agent whose capacity is full", async () => {
    const full = await createSkilledAgent(
      "full@example.com",
      [{ category: "billing", language: "en" }],
      2
    );
    await fillAgent(full, 2, customer);
    const ticket = await createTriagedTicket(customer);

    expect(await assignTicket(ticket.id, "triaged")).toEqual({
      kind: "no_agent"
    });
    expect(await ticketStatus(ticket.id)).toBe("triaged");
  });

  it("picks the agent with the fewest open tickets", async () => {
    const busy = await createSkilledAgent("busy@example.com", [
      { category: "billing", language: "en" }
    ]);
    const light = await createSkilledAgent("light@example.com", [
      { category: "billing", language: "en" }
    ]);
    await fillAgent(busy, 2, customer);
    await fillAgent(light, 1, customer);
    const ticket = await createTriagedTicket(customer);

    expect(await assignTicket(ticket.id, "triaged")).toMatchObject({
      agentId: light.id
    });
  });

  it("breaks a tie with the oldest last assignment", async () => {
    const recent = await createSkilledAgent("recent@example.com", [
      { category: "billing", language: "en" }
    ]);
    const older = await createSkilledAgent("older@example.com", [
      { category: "billing", language: "en" }
    ]);
    await setLastAssignedAgo(recent, 5);
    await setLastAssignedAgo(older, 60);
    const ticket = await createTriagedTicket(customer);

    expect(await assignTicket(ticket.id, "triaged")).toMatchObject({
      agentId: older.id
    });
  });

  it("prefers an agent who was never assigned in a tie", async () => {
    const assignedBefore = await createSkilledAgent("before@example.com", [
      { category: "billing", language: "en" }
    ]);
    const never = await createSkilledAgent("never@example.com", [
      { category: "billing", language: "en" }
    ]);
    await setLastAssignedAgo(assignedBefore, 60);
    const ticket = await createTriagedTicket(customer);

    expect(await assignTicket(ticket.id, "triaged")).toMatchObject({
      agentId: never.id
    });
  });

  it("skips a ticket that is already assigned", async () => {
    await createSkilledAgent("agent@example.com", [
      { category: "billing", language: "en" }
    ]);
    const ticket = await createTriagedTicket(customer);

    await assignTicket(ticket.id, "triaged");

    expect(await assignTicket(ticket.id, "triaged")).toEqual({
      kind: "skipped"
    });
  });

  it("never overfills an agent when two assignments run at once", async () => {
    const agent = await createSkilledAgent(
      "solo@example.com",
      [{ category: "billing", language: "en" }],
      1
    );
    const first = await createTriagedTicket(customer);
    const second = await createTriagedTicket(customer);

    const results = await Promise.all([
      assignTicket(first.id, "triaged"),
      assignTicket(second.id, "triaged")
    ]);

    expect(results.map((result) => result.kind).sort()).toEqual([
      "assigned",
      "no_agent"
    ]);
    const open = await AppDataSource.getRepository(Ticket).countBy({
      assigneeId: agent.id,
      status: "assigned"
    });
    expect(open).toBe(1);
  });
});

describe("waiting queue", () => {
  it("returns the freed agent's waiting tickets, oldest urgent first", async () => {
    const agent = await createSkilledAgent("queue@example.com", [
      { category: "billing", language: "en" }
    ]);
    const oldNormal = await createTriagedTicket(customer, {
      priority: "normal"
    });
    const oldUrgent = await createTriagedTicket(customer, {
      priority: "urgent"
    });
    const newUrgent = await createTriagedTicket(customer, {
      priority: "urgent"
    });
    await createTriagedTicket(customer, { category: "bug" });
    await setCreatedAgo(oldNormal.id, 30);
    await setCreatedAgo(oldUrgent.id, 20);
    await setCreatedAgo(newUrgent.id, 10);

    const ids = await findWaitingTicketsForAgent(
      AppDataSource.manager,
      agent.id
    );

    expect(ids).toEqual([oldUrgent.id, newUrgent.id, oldNormal.id]);
  });

  it("the sweeper assigns tickets waiting over a minute with reason sweeper", async () => {
    const agent = await createSkilledAgent("sweep@example.com", [
      { category: "billing", language: "en" }
    ]);
    const waiting = await createTriagedTicket(customer);
    const fresh = await createTriagedTicket(customer);
    await setCreatedAgo(waiting.id, 5);

    await assignWaitingTickets(new Date());

    expect(await assigneeOf(waiting.id)).toBe(agent.id);
    expect(await ticketStatus(fresh.id)).toBe("triaged");

    const rows = await AppDataSource.getRepository(OutBox).find();
    expect(rows.map((row) => row.payload)).toMatchObject([
      {
        type: "ticket.assigned",
        ticketId: waiting.id,
        data: { assigneeId: agent.id, reason: "sweeper" }
      }
    ]);
  });
});
