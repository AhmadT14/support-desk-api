import { beforeEach, describe, expect, it, vi } from "vitest";
import { isKnownDown, publish } from "../../src/bus/eventBus.js";
import { AppDataSource } from "../../src/db/config.js";
import { Ticket } from "../../src/db/entities/Ticket.js";
import type { User } from "../../src/db/entities/User.js";
import { republishUnconfirmedTickets } from "../../src/services/ticketService.js";
import { createAgent, createCustomer, createTicket } from "./helpers.js";

let customer: User;

async function ticketCreatedAgo(
  minutes: number,
  changes: Partial<Ticket> = {}
): Promise<Ticket> {
  const ticket = await createTicket(customer);
  await AppDataSource.getRepository(Ticket).update(ticket.id, changes);
  await AppDataSource.query(
    `UPDATE "tickets" SET "createdAt" = now() - make_interval(mins => $2) WHERE "id" = $1`,
    [ticket.id, minutes]
  );
  return ticket;
}

function publishedTicketIds(): string[] {
  return vi.mocked(publish).mock.calls.map(([event]) => event.ticketId);
}

async function publishedAt(ticketId: string): Promise<Date | null> {
  const ticket = await AppDataSource.getRepository(Ticket).findOneByOrFail({
    id: ticketId
  });
  return ticket.createdEventPublishedAt;
}

beforeEach(async () => {
  vi.mocked(publish).mockReset();
  vi.mocked(publish).mockResolvedValue(undefined);
  vi.mocked(isKnownDown).mockReturnValue(false);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  customer = await createCustomer("sweeper@example.com");
});

describe("republishUnconfirmedTickets", () => {
  it("republishes ticket.created for old unconfirmed new tickets, oldest first, and marks them", async () => {
    const newer = await ticketCreatedAgo(6);
    const older = await ticketCreatedAgo(30);

    await republishUnconfirmedTickets();

    expect(publishedTicketIds()).toEqual([older.id, newer.id]);
    expect(vi.mocked(publish).mock.calls[0]?.[0]).toMatchObject({
      type: "ticket.created",
      ticketId: older.id
    });
    expect(await publishedAt(older.id)).not.toBeNull();
    expect(await publishedAt(newer.id)).not.toBeNull();
  });

  it("skips tickets that are recent, already confirmed, or no longer new", async () => {
    const agent = await createAgent("sweeper-agent@example.com");
    await ticketCreatedAgo(1);
    await ticketCreatedAgo(30, { createdEventPublishedAt: new Date() });
    await ticketCreatedAgo(30, { status: "assigned", assigneeId: agent.id });

    await republishUnconfirmedTickets();

    expect(publish).not.toHaveBeenCalled();
  });

  it("does not republish a ticket again on the next run", async () => {
    await ticketCreatedAgo(30);

    await republishUnconfirmedTickets();
    await republishUnconfirmedTickets();

    expect(publish).toHaveBeenCalledOnce();
  });

  it("leaves a ticket unmarked when its publish fails, and goes on with the next one", async () => {
    const failing = await ticketCreatedAgo(30);
    const next = await ticketCreatedAgo(20);
    vi.mocked(publish).mockRejectedValueOnce(new Error("no confirm"));

    await republishUnconfirmedTickets();

    expect(publishedTicketIds()).toEqual([failing.id, next.id]);
    expect(await publishedAt(failing.id)).toBeNull();
    expect(await publishedAt(next.id)).not.toBeNull();
  });

  it("publishes nothing while RabbitMQ is known to be down", async () => {
    const ticket = await ticketCreatedAgo(30);
    vi.mocked(isKnownDown).mockReturnValue(true);

    await republishUnconfirmedTickets();

    expect(publish).not.toHaveBeenCalled();
    expect(await publishedAt(ticket.id)).toBeNull();
  });

  it("stops the run when RabbitMQ goes down in the middle", async () => {
    const first = await ticketCreatedAgo(30);
    const second = await ticketCreatedAgo(20);
    vi.mocked(isKnownDown).mockReturnValueOnce(false).mockReturnValueOnce(true);

    await republishUnconfirmedTickets();

    expect(publishedTicketIds()).toEqual([first.id]);
    expect(await publishedAt(second.id)).toBeNull();
  });
});
