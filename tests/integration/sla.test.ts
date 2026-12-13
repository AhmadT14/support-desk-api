import { beforeEach, describe, expect, it } from "vitest";
import { AppDataSource } from "../../src/db/config.js";
import { Ticket } from "../../src/db/entities/Ticket.js";
import type { User } from "../../src/db/entities/User.js";
import type { Clock } from "../../src/domain/sla.js";
import {
  BreachResult,
  breachTicket,
  runSlaCheck
} from "../../src/services/slaService.js";
import {
  createCustomer,
  createSkilledAgent,
  createTriagedTicket,
  waitForLockWaiters
} from "./helpers.js";
import type { TicketEvent } from "../../src/bus/events.js";
import { Outbox } from "../../src/db/entities/Outbox.js";
import { lockBreachableTicket } from "../../src/db/repositories/slaRepository.js";
import { clearDiscordTokensCreatedBefore } from "../../src/db/repositories/ticketRepository.js";
import { TOKEN_LIFETIME_MS } from "../../src/discord/followUp.js";

const MINUTE = 60 * 1000;
let start: number;
let customer: User;

function clockAt(minutes: number): Clock {
  return () => new Date(start + minutes * MINUTE);
}

async function published(): Promise<TicketEvent[]> {
  const rows = await AppDataSource.getRepository(Outbox).find({
    order: { id: "ASC" }
  });
  return rows.map((row) => row.payload);
}

function findTicket(id: string): Promise<Ticket> {
  return AppDataSource.getRepository(Ticket).findOneByOrFail({ id });
}

async function ticketDueIn(minutes: number, assignee?: User): Promise<Ticket> {
  const ticket = await createTriagedTicket(customer, {
    slaDueAt: new Date(start + minutes * MINUTE)
  });
  if (assignee) {
    await AppDataSource.getRepository(Ticket).update(ticket.id, {
      status: "assigned",
      assigneeId: assignee.id
    });
  }
  return ticket;
}

function billingAgent(email: string): Promise<User> {
  return createSkilledAgent(email, [{ category: "billing", language: "en" }]);
}

beforeEach(async () => {
  start = Date.now();
  customer = await createCustomer("customer@example.com");
});

describe("SLA watcher", () => {
  it("does nothing before the deadline", async () => {
    const agent = await billingAgent("a@example.com");
    const ticket = await ticketDueIn(60, agent);

    await runSlaCheck(clockAt(30));

    expect((await findTicket(ticket.id)).slaBreachedAt).toBeNull();
    expect(await published()).toHaveLength(0);
  });

  it("past the deadline: breaches once, reassigns, publishes both events", async () => {
    const current = await billingAgent("current@example.com");
    const other = await billingAgent("other@example.com");
    const ticket = await ticketDueIn(60, current);

    await runSlaCheck(clockAt(61));

    const breached = await findTicket(ticket.id);
    expect(breached.assigneeId).toBe(other.id);
    expect(breached.slaBreachedAt?.getTime()).toBe(start + 61 * MINUTE);
    expect(await published()).toMatchObject([
      {
        type: "ticket.sla_breached",
        ticketId: ticket.id,
        data: { previousAssigneeId: current.id, newAssigneeId: other.id }
      },
      {
        type: "ticket.assigned",
        ticketId: ticket.id,
        data: {
          assigneeId: other.id,
          previousAssigneeId: current.id,
          reason: "sla_breach"
        }
      }
    ]);

    await runSlaCheck(clockAt(62));

    expect(await published()).toHaveLength(2);
    expect((await findTicket(ticket.id)).slaBreachedAt?.getTime()).toBe(
      start + 61 * MINUTE
    );
  });

  it("keeps the current agent when nobody else is free", async () => {
    const current = await billingAgent("current@example.com");
    const ticket = await ticketDueIn(60, current);

    await runSlaCheck(clockAt(61));

    const breached = await findTicket(ticket.id);
    expect(breached.assigneeId).toBe(current.id);
    expect(breached.slaBreachedAt).not.toBeNull();
    expect(await published()).toMatchObject([
      { type: "ticket.sla_breached", data: { newAssigneeId: null } }
    ]);
  });

  it("assigns a waiting triaged ticket when an agent is free", async () => {
    const agent = await billingAgent("a@example.com");
    const ticket = await ticketDueIn(60);

    await runSlaCheck(clockAt(61));

    const breached = await findTicket(ticket.id);
    expect(breached.status).toBe("assigned");
    expect(breached.assigneeId).toBe(agent.id);
    expect((await published()).map((event) => event.type)).toEqual([
      "ticket.sla_breached",
      "ticket.assigned"
    ]);
  });

  it("leaves a triaged ticket waiting when no agent exists", async () => {
    const ticket = await ticketDueIn(60);

    await runSlaCheck(clockAt(61));

    const breached = await findTicket(ticket.id);
    expect(breached.status).toBe("triaged");
    expect(breached.assigneeId).toBeNull();
    expect(breached.slaBreachedAt).not.toBeNull();
  });

  it("an agent reply stops the clock", async () => {
    const agent = await billingAgent("a@example.com");
    const ticket = await ticketDueIn(60, agent);
    await AppDataSource.getRepository(Ticket).update(ticket.id, {
      firstAgentReplyAt: new Date(start + 10 * MINUTE)
    });

    await runSlaCheck(clockAt(61));

    expect((await findTicket(ticket.id)).slaBreachedAt).toBeNull();
    expect(await published()).toHaveLength(0);
  });

  it("keeps going while the batch is full", async () => {
    const tickets = [];
    for (let i = 0; i < 5; i++) {
      tickets.push(await ticketDueIn(60));
    }

    await runSlaCheck(clockAt(61), 2);

    for (const ticket of tickets) {
      expect((await findTicket(ticket.id)).slaBreachedAt).not.toBeNull();
    }
  });

  it("two watchers at once breach a ticket only once", async () => {
    const current = await billingAgent("current@example.com");
    await billingAgent("other@example.com");
    const ticket = await ticketDueIn(60, current);
    const clock = clockAt(61);

    let running!: Promise<BreachResult[]>;
    await AppDataSource.transaction(async (manager) => {
      expect(
        await lockBreachableTicket(manager, ticket.id, clock())
      ).not.toBeNull();
      running = Promise.all([
        breachTicket(ticket.id, clock),
        breachTicket(ticket.id, clock)
      ]);
      await waitForLockWaiters(2);
    });
    const results = await running;

    expect(results.map((result) => result.kind).sort()).toEqual([
      "breached",
      "skipped"
    ]);
  });
  it("clears Discord tokens older than 15 minutes and keeps newer ones", async () => {
    const customer = await createCustomer("c@example.com");
    const repo = AppDataSource.getRepository(Ticket);
    const now = new Date("2026-12-01T09:00:00.000Z");
    const base = {
      customerId: customer.id,
      subject: "s",
      source: "discord" as const
    };

    const old = await repo.save({
      ...base,
      sourceRef: "i-old",
      discordToken: "old-token",
      createdAt: new Date(now.getTime() - 16 * 60_000)
    });
    const fresh = await repo.save({
      ...base,
      sourceRef: "i-new",
      discordToken: "new-token",
      createdAt: new Date(now.getTime() - 60_000)
    });

    await clearDiscordTokensCreatedBefore(
      new Date(now.getTime() - TOKEN_LIFETIME_MS)
    );

    expect(
      (await repo.findOneByOrFail({ id: old.id })).discordToken
    ).toBeNull();
    expect((await repo.findOneByOrFail({ id: fresh.id })).discordToken).toBe(
      "new-token"
    );
  });
});
