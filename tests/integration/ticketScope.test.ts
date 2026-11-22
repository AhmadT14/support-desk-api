import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../src/createApp.js";
import type { Ticket } from "../../src/db/entities/Ticket.js";
import type { User } from "../../src/db/entities/User.js";
import {
  bearer,
  countMessages,
  createAdmin,
  createAgent,
  createCustomer,
  createTicket,
  ticketStatus
} from "./helpers.js";

const app = createApp();

let customerA: User;
let customerB: User;
let agentX: User;
let agentY: User;
let ticketOfA: Ticket;
let ticketOfB: Ticket;
let ticketOfY: Ticket;

beforeEach(async () => {
  customerA = await createCustomer("a@example.com");
  customerB = await createCustomer("b@example.com");
  agentX = await createAgent("x@example.com");
  agentY = await createAgent("y@example.com");
  ticketOfA = await createTicket(customerA, agentX);
  ticketOfB = await createTicket(customerB);
  ticketOfY = await createTicket(customerB, agentY);
});

function expectTicketNotFound(response: request.Response) {
  expect(response.status).toBe(404);
  expect(response.body).toMatchObject({ error: { code: "TICKET_NOT_FOUND" } });
}

describe("GET /tickets/:id", () => {
  it("returns the ticket to its customer", async () => {
    const response = await request(app)
      .get(`/tickets/${ticketOfA.id}`)
      .set("Authorization", bearer(customerA));

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ id: ticketOfA.id });
  });

  it("returns 404 when customer B asks for customer A's ticket", async () => {
    const response = await request(app)
      .get(`/tickets/${ticketOfA.id}`)
      .set("Authorization", bearer(customerB));

    expectTicketNotFound(response);
  });

  it("returns the ticket to its assigned agent", async () => {
    const response = await request(app)
      .get(`/tickets/${ticketOfA.id}`)
      .set("Authorization", bearer(agentX));

    expect(response.status).toBe(200);
  });

  it("returns 404 when an agent asks for a ticket assigned to someone else", async () => {
    const response = await request(app)
      .get(`/tickets/${ticketOfA.id}`)
      .set("Authorization", bearer(agentY));

    expectTicketNotFound(response);
  });
});

describe("POST /tickets/:id/messages", () => {
  it("adds a message for the ticket's customer", async () => {
    const response = await request(app)
      .post(`/tickets/${ticketOfA.id}/messages`)
      .set("Authorization", bearer(customerA))
      .send({ body: "Any update?" });

    expect(response.status).toBe(201);
    expect(await countMessages(ticketOfA.id)).toBe(1);
  });

  it("returns 404 and adds nothing when customer B writes on customer A's ticket", async () => {
    const response = await request(app)
      .post(`/tickets/${ticketOfA.id}/messages`)
      .set("Authorization", bearer(customerB))
      .send({ body: "Not my ticket" });

    expectTicketNotFound(response);
    expect(await countMessages(ticketOfA.id)).toBe(0);
  });

  it("adds a message for the assigned agent", async () => {
    const response = await request(app)
      .post(`/tickets/${ticketOfA.id}/messages`)
      .set("Authorization", bearer(agentX))
      .send({ body: "Looking into it" });

    expect(response.status).toBe(201);
    expect(await countMessages(ticketOfA.id)).toBe(1);
  });

  it("returns 404 and adds nothing when an agent writes on a ticket assigned to someone else", async () => {
    const response = await request(app)
      .post(`/tickets/${ticketOfA.id}/messages`)
      .set("Authorization", bearer(agentY))
      .send({ body: "Not my ticket" });

    expectTicketNotFound(response);
    expect(await countMessages(ticketOfA.id)).toBe(0);
  });

  it("returns 403 and adds nothing when an admin writes on a ticket", async () => {
    const admin = await createAdmin("admin@example.com");

    const response = await request(app)
      .post(`/tickets/${ticketOfA.id}/messages`)
      .set("Authorization", bearer(admin))
      .send({ body: "Admin note" });

    expect(response.status).toBe(403);
    expect(response.body).toMatchObject({ error: { code: "FORBIDDEN" } });
    expect(await countMessages(ticketOfA.id)).toBe(0);
  });
});

describe("PATCH /tickets/:id/status", () => {
  it("lets the assigned agent resolve the ticket", async () => {
    const response = await request(app)
      .patch(`/tickets/${ticketOfA.id}/status`)
      .set("Authorization", bearer(agentX))
      .send({ status: "resolved" });

    expect(response.status).toBe(200);
    expect(await ticketStatus(ticketOfA.id)).toBe("resolved");
  });

  it("returns 404 and keeps the status when an agent changes a ticket assigned to someone else", async () => {
    const response = await request(app)
      .patch(`/tickets/${ticketOfA.id}/status`)
      .set("Authorization", bearer(agentY))
      .send({ status: "resolved" });

    expectTicketNotFound(response);
    expect(await ticketStatus(ticketOfA.id)).toBe("assigned");
  });

  it("returns 403 and keeps the status when customer B changes customer A's ticket", async () => {
    const response = await request(app)
      .patch(`/tickets/${ticketOfA.id}/status`)
      .set("Authorization", bearer(customerB))
      .send({ status: "resolved" });

    expect(response.status).toBe(403);
    expect(await ticketStatus(ticketOfA.id)).toBe("assigned");
  });
});

describe("GET /tickets", () => {
  function listIds(response: request.Response): string[] {
    const body = response.body as { items: { id: string }[] };
    return body.items.map((item) => item.id);
  }

  it("shows customer B only their own tickets", async () => {
    const response = await request(app)
      .get("/tickets")
      .set("Authorization", bearer(customerB));

    expect(response.status).toBe(200);
    expect(listIds(response).sort()).toEqual(
      [ticketOfB.id, ticketOfY.id].sort()
    );
    expect(listIds(response)).not.toContain(ticketOfA.id);
  });

  it("shows an agent only the tickets assigned to them", async () => {
    const response = await request(app)
      .get("/tickets")
      .set("Authorization", bearer(agentY));

    expect(response.status).toBe(200);
    expect(listIds(response)).toEqual([ticketOfY.id]);
  });
});
