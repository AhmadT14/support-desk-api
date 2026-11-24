import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthUser } from "../../../src/auth/jwt.js";
import { publishInBackground } from "../../../src/bus/eventBus.js";
import type { Ticket } from "../../../src/db/entities/Ticket.js";
import type { TicketMessage } from "../../../src/db/entities/TicketMessage.js";
import type { TriageResult } from "../../../src/db/entities/TriageResult.js";
import type { User } from "../../../src/db/entities/User.js";
import {
  findTicketById,
  findTicketBySourceRef,
  findTicketForUpdate,
  findTickets,
  insertDiscordTicket,
  insertTicket,
  insertTicketMessage,
  markCreatedEventPublished,
  markFirstAgentReply,
  saveTicketStatus
} from "../../../src/db/repositories/ticketRepository.js";
import { findOrCreateDiscordCustomer } from "../../../src/db/repositories/userRepository.js";
import type { TicketStatus } from "../../../src/domain/enums.js";
import {
  InvalidStatusChangeError,
  TicketNotFoundError
} from "../../../src/errors/appErrors.js";
import {
  changeTicketStatus,
  createDiscordTicket,
  createTicket,
  createTicketMessage,
  getTicket,
  getTickets
} from "../../../src/services/ticketService.js";

const { manager, transaction } = vi.hoisted(() => {
  const manager = { name: "transaction manager" };
  const transaction = vi.fn((run: (transactionManager: unknown) => unknown) =>
    run(manager)
  );

  return { manager, transaction };
});

vi.mock("../../../src/db/config.js", () => ({
  AppDataSource: { transaction }
}));
vi.mock("../../../src/db/repositories/ticketRepository.js", () => ({
  findTicketById: vi.fn(),
  findTicketBySourceRef: vi.fn(),
  findTicketForUpdate: vi.fn(),
  findTickets: vi.fn(),
  insertDiscordTicket: vi.fn(),
  insertTicket: vi.fn(),
  insertTicketMessage: vi.fn(),
  markCreatedEventPublished: vi.fn(),
  markFirstAgentReply: vi.fn(),
  saveTicketStatus: vi.fn()
}));
vi.mock("../../../src/db/repositories/userRepository.js", () => ({
  findOrCreateDiscordCustomer: vi.fn()
}));
vi.mock("../../../src/bus/eventBus.js", () => ({
  publishInBackground: vi.fn()
}));

const TICKET_ID = "3f2a1b4c-5d6e-4f70-8a9b-0c1d2e3f4a5b";
const CREATED_AT = new Date("2026-01-01T10:00:00Z");

const customer: AuthUser = { id: 1, role: "customer" };
const agent: AuthUser = { id: 2, role: "agent" };
const admin: AuthUser = { id: 3, role: "admin" };

function buildTicket(overrides: Partial<Ticket> = {}): Ticket {
  return {
    id: TICKET_ID,
    customerId: customer.id,
    assigneeId: null,
    subject: "Can't log in",
    status: "new",
    priority: null,
    category: null,
    source: "api",
    sourceRef: null,
    discordToken: null,
    createdAt: CREATED_AT,
    updatedAt: CREATED_AT,
    createdEventPublishedAt: null,
    slaDueAt: null,
    firstAgentReplyAt: null,
    slaBreachedAt: null,
    ...overrides
  } as Ticket;
}

function buildMessage(overrides: Partial<TicketMessage> = {}): TicketMessage {
  return {
    id: 10,
    ticketId: TICKET_ID,
    authorId: customer.id,
    body: "I get an error after entering my password.",
    createdAt: CREATED_AT,
    ...overrides
  } as TicketMessage;
}

function buildTriage(): TriageResult {
  return {
    ticketId: TICKET_ID,
    method: "llm",
    category: "account_access",
    priority: "high",
    language: "en",
    sentiment: "negative",
    summary: "Customer can't log in.",
    promptVersion: 1,
    latencyMs: 250,
    createdAt: CREATED_AT
  } as TriageResult;
}

function ticketResponse(overrides: Partial<Ticket> = {}) {
  return {
    id: TICKET_ID,
    customerId: customer.id,
    assigneeId: null,
    subject: "Can't log in",
    status: "new",
    priority: null,
    category: null,
    source: "api",
    createdAt: CREATED_AT,
    updatedAt: CREATED_AT,
    slaDueAt: null,
    firstAgentReplyAt: null,
    slaBreachedAt: null,
    ...overrides
  };
}

beforeEach(() => {
  vi.resetAllMocks();
});

function publishedEvent() {
  expect(publishInBackground).toHaveBeenCalledOnce();
  const [event, onConfirmed] =
    vi.mocked(publishInBackground).mock.calls[0] ?? [];
  return { event, onConfirmed };
}

describe("createTicket", () => {
  it("saves the ticket and its first message in one transaction", async () => {
    vi.mocked(insertTicket).mockResolvedValue(buildTicket());

    const result = await createTicket(customer, {
      subject: "Can't log in",
      body: "I get an error after entering my password."
    });

    expect(transaction).toHaveBeenCalledOnce();
    expect(insertTicket).toHaveBeenCalledWith(manager, {
      customerId: customer.id,
      subject: "Can't log in",
      source: "api"
    });
    expect(insertTicketMessage).toHaveBeenCalledWith(manager, {
      ticketId: TICKET_ID,
      authorId: customer.id,
      body: "I get an error after entering my password."
    });
    expect(result).toEqual(ticketResponse());
  });

  it("leaves internal columns out of the response", async () => {
    vi.mocked(insertTicket).mockResolvedValue(
      buildTicket({ sourceRef: "interaction-1", discordToken: "secret-token" })
    );

    const result = await createTicket(customer, {
      subject: "Can't log in",
      body: "Details"
    });

    expect(result).not.toHaveProperty("sourceRef");
    expect(result).not.toHaveProperty("discordToken");
    expect(result).not.toHaveProperty("createdEventPublishedAt");
  });

  it("fails when the first message can't be saved", async () => {
    vi.mocked(insertTicket).mockResolvedValue(buildTicket());
    vi.mocked(insertTicketMessage).mockRejectedValue(
      new Error("insert failed")
    );

    await expect(
      createTicket(customer, { subject: "Can't log in", body: "Details" })
    ).rejects.toThrow("insert failed");
    expect(publishInBackground).not.toHaveBeenCalled();
  });

  it("publishes ticket.created after the commit and marks it published once confirmed", async () => {
    vi.mocked(insertTicket).mockResolvedValue(buildTicket());
    vi.mocked(markCreatedEventPublished).mockResolvedValue(undefined);

    await createTicket(customer, { subject: "Can't log in", body: "Details" });

    const { event, onConfirmed } = publishedEvent();
    expect(event).toMatchObject({
      type: "ticket.created",
      ticketId: TICKET_ID,
      data: { customerId: customer.id, source: "api" }
    });
    expect(markCreatedEventPublished).not.toHaveBeenCalled();

    await onConfirmed?.();

    expect(markCreatedEventPublished).toHaveBeenCalledWith(TICKET_ID);
  });
});

describe("createDiscordTicket", () => {
  const input = {
    discordUserId: "discord-user-1",
    interactionId: "interaction-1",
    interactionToken: "interaction-token",
    subject: "Can't log in",
    body: "I get an error after entering my password."
  };
  const discordCustomer = { id: 42, role: "customer" } as User;

  beforeEach(() => {
    vi.mocked(findOrCreateDiscordCustomer).mockResolvedValue(discordCustomer);
  });

  it("creates the ticket and its first message for the Discord customer", async () => {
    vi.mocked(insertDiscordTicket).mockResolvedValue(
      buildTicket({ customerId: 42, source: "discord" })
    );

    const result = await createDiscordTicket(input);

    expect(findOrCreateDiscordCustomer).toHaveBeenCalledWith(
      manager,
      "discord-user-1"
    );
    expect(insertDiscordTicket).toHaveBeenCalledWith(manager, {
      customerId: 42,
      subject: "Can't log in",
      sourceRef: "interaction-1",
      discordToken: "interaction-token"
    });
    expect(insertTicketMessage).toHaveBeenCalledWith(manager, {
      ticketId: TICKET_ID,
      authorId: 42,
      body: "I get an error after entering my password."
    });
    expect(findTicketBySourceRef).not.toHaveBeenCalled();
    expect(result).toEqual(
      ticketResponse({ customerId: 42, source: "discord" })
    );
    expect(publishedEvent().event).toMatchObject({
      type: "ticket.created",
      ticketId: TICKET_ID,
      data: { customerId: 42, source: "discord" }
    });
  });

  it("returns the existing ticket when the interaction was already handled", async () => {
    vi.mocked(insertDiscordTicket).mockResolvedValue(null);
    vi.mocked(findTicketBySourceRef).mockResolvedValue(
      buildTicket({ customerId: 42, source: "discord", status: "triaged" })
    );

    const result = await createDiscordTicket(input);

    expect(findTicketBySourceRef).toHaveBeenCalledWith(
      manager,
      "interaction-1"
    );
    expect(insertTicketMessage).not.toHaveBeenCalled();
    expect(result).toEqual(
      ticketResponse({ customerId: 42, source: "discord", status: "triaged" })
    );
    expect(publishInBackground).not.toHaveBeenCalled();
  });
});

describe("getTicket", () => {
  it.each([
    { user: customer, scope: { customerId: customer.id } },
    { user: agent, scope: { assigneeId: agent.id } },
    { user: admin, scope: {} }
  ])("limits a $user.role to their own tickets", async ({ user, scope }) => {
    vi.mocked(findTicketById).mockResolvedValue({
      ticket: buildTicket(),
      messages: [],
      triage: null
    });

    await getTicket(user, TICKET_ID);

    expect(findTicketById).toHaveBeenCalledWith(TICKET_ID, scope);
  });

  it("returns the ticket with its messages and triage", async () => {
    vi.mocked(findTicketById).mockResolvedValue({
      ticket: buildTicket({ status: "triaged", priority: "high" }),
      messages: [
        buildMessage(),
        buildMessage({ id: 11, authorId: agent.id, body: "Looking into it." })
      ],
      triage: buildTriage()
    });

    const result = await getTicket(customer, TICKET_ID);

    expect(result).toEqual({
      ...ticketResponse({ status: "triaged", priority: "high" }),
      messages: [
        {
          id: 10,
          authorId: customer.id,
          body: "I get an error after entering my password.",
          createdAt: CREATED_AT
        },
        {
          id: 11,
          authorId: agent.id,
          body: "Looking into it.",
          createdAt: CREATED_AT
        }
      ],
      triage: {
        method: "llm",
        category: "account_access",
        priority: "high",
        language: "en",
        sentiment: "negative",
        summary: "Customer can't log in.",
        createdAt: CREATED_AT
      }
    });
  });

  it("returns null triage when the ticket isn't triaged yet", async () => {
    vi.mocked(findTicketById).mockResolvedValue({
      ticket: buildTicket(),
      messages: [buildMessage()],
      triage: null
    });

    const result = await getTicket(customer, TICKET_ID);

    expect(result.triage).toBeNull();
  });

  it("throws TicketNotFoundError when no ticket is in the user's scope", async () => {
    vi.mocked(findTicketById).mockResolvedValue(null);

    await expect(getTicket(customer, TICKET_ID)).rejects.toThrow(
      TicketNotFoundError
    );
  });
});

describe("getTickets", () => {
  it.each([
    { user: customer, scope: { customerId: customer.id } },
    { user: agent, scope: { assigneeId: agent.id } },
    { user: admin, scope: {} }
  ])("limits a $user.role to their own tickets", async ({ user, scope }) => {
    vi.mocked(findTickets).mockResolvedValue([[], 0]);

    await getTickets(user, { page: 2, limit: 10 });

    expect(findTickets).toHaveBeenCalledWith({ ...scope, page: 2, limit: 10 });
  });

  it("passes the status and priority filters on", async () => {
    vi.mocked(findTickets).mockResolvedValue([[], 0]);

    await getTickets(admin, {
      status: "assigned",
      priority: "urgent",
      page: 1,
      limit: 20
    });

    expect(findTickets).toHaveBeenCalledWith({
      status: "assigned",
      priority: "urgent",
      page: 1,
      limit: 20
    });
  });

  it("returns the page of tickets with the total", async () => {
    const secondId = "9b8c7d6e-5f4a-4b3c-9d2e-1f0a9b8c7d6e";
    vi.mocked(findTickets).mockResolvedValue([
      [buildTicket(), buildTicket({ id: secondId, subject: "Refund" })],
      7
    ]);

    const result = await getTickets(customer, { page: 1, limit: 2 });

    expect(result).toEqual({
      items: [
        ticketResponse(),
        ticketResponse({ id: secondId, subject: "Refund" })
      ],
      page: 1,
      limit: 2,
      total: 7
    });
  });
});

describe("createTicketMessage", () => {
  const body = { body: "Any update?" };

  it("throws TicketNotFoundError when no ticket is in the user's scope", async () => {
    vi.mocked(findTicketForUpdate).mockResolvedValue(null);

    await expect(
      createTicketMessage(customer, TICKET_ID, body)
    ).rejects.toThrow(TicketNotFoundError);

    expect(findTicketForUpdate).toHaveBeenCalledWith(manager, TICKET_ID, {
      customerId: customer.id
    });
    expect(insertTicketMessage).not.toHaveBeenCalled();
  });

  it("rejects a message on a closed ticket", async () => {
    vi.mocked(findTicketForUpdate).mockResolvedValue(
      buildTicket({ status: "closed", assigneeId: agent.id })
    );

    const attempt = createTicketMessage(customer, TICKET_ID, body);

    await expect(attempt).rejects.toThrow(InvalidStatusChangeError);
    await expect(attempt).rejects.toThrow(
      "A closed ticket can't receive messages"
    );
    expect(insertTicketMessage).not.toHaveBeenCalled();
  });

  it("saves a customer's message without marking the first agent reply", async () => {
    vi.mocked(findTicketForUpdate).mockResolvedValue(
      buildTicket({ status: "assigned", assigneeId: agent.id })
    );
    vi.mocked(insertTicketMessage).mockResolvedValue(
      buildMessage({ body: "Any update?" })
    );

    const result = await createTicketMessage(customer, TICKET_ID, body);

    expect(insertTicketMessage).toHaveBeenCalledWith(manager, {
      ticketId: TICKET_ID,
      authorId: customer.id,
      body: "Any update?"
    });
    expect(markFirstAgentReply).not.toHaveBeenCalled();
    expect(result).toEqual({
      id: 10,
      authorId: customer.id,
      body: "Any update?",
      createdAt: CREATED_AT
    });
  });

  it("marks the first agent reply when the assigned agent posts", async () => {
    vi.mocked(findTicketForUpdate).mockResolvedValue(
      buildTicket({ status: "assigned", assigneeId: agent.id })
    );
    vi.mocked(insertTicketMessage).mockResolvedValue(
      buildMessage({ authorId: agent.id, body: "Looking into it." })
    );

    await createTicketMessage(agent, TICKET_ID, { body: "Looking into it." });

    expect(findTicketForUpdate).toHaveBeenCalledWith(manager, TICKET_ID, {
      assigneeId: agent.id
    });
    expect(markFirstAgentReply).toHaveBeenCalledWith(manager, TICKET_ID);
  });
});

describe("changeTicketStatus", () => {
  it.each([
    { from: "assigned", to: "resolved" },
    { from: "resolved", to: "closed" }
  ] as const)("moves a ticket from $from to $to", async ({ from, to }) => {
    const ticket = buildTicket({ status: from, assigneeId: agent.id });
    vi.mocked(findTicketForUpdate).mockResolvedValue(ticket);
    vi.mocked(saveTicketStatus).mockResolvedValue(
      buildTicket({ status: to, assigneeId: agent.id })
    );

    const result = await changeTicketStatus(agent, TICKET_ID, { status: to });

    expect(findTicketForUpdate).toHaveBeenCalledWith(manager, TICKET_ID, {
      assigneeId: agent.id
    });
    expect(saveTicketStatus).toHaveBeenCalledWith(manager, ticket, to);
    expect(result).toEqual(
      ticketResponse({ status: to, assigneeId: agent.id })
    );
  });

  it.each([
    { from: "new", to: "resolved" },
    { from: "triaged", to: "resolved" },
    { from: "resolved", to: "resolved" },
    { from: "closed", to: "resolved" },
    { from: "new", to: "closed" },
    { from: "triaged", to: "closed" },
    { from: "assigned", to: "closed" },
    { from: "closed", to: "closed" }
  ] as const)("rejects moving from $from to $to", async ({ from, to }) => {
    const status: TicketStatus = from;
    vi.mocked(findTicketForUpdate).mockResolvedValue(buildTicket({ status }));

    const attempt = changeTicketStatus(admin, TICKET_ID, { status: to });

    await expect(attempt).rejects.toThrow(InvalidStatusChangeError);
    await expect(attempt).rejects.toThrow(
      `A ticket can't go from ${from} to ${to}`
    );
    expect(saveTicketStatus).not.toHaveBeenCalled();
    expect(publishInBackground).not.toHaveBeenCalled();
  });

  it("publishes ticket.resolved with the assignee after resolving", async () => {
    vi.mocked(findTicketForUpdate).mockResolvedValue(
      buildTicket({ status: "assigned", assigneeId: agent.id })
    );
    vi.mocked(saveTicketStatus).mockResolvedValue(
      buildTicket({ status: "resolved", assigneeId: agent.id })
    );

    await changeTicketStatus(agent, TICKET_ID, { status: "resolved" });

    const { event, onConfirmed } = publishedEvent();
    expect(event).toMatchObject({
      type: "ticket.resolved",
      ticketId: TICKET_ID,
      data: { assigneeId: agent.id }
    });
    expect(onConfirmed).toBeUndefined();
  });

  it("doesn't publish ticket.resolved when the ticket has no assignee", async () => {
    vi.mocked(findTicketForUpdate).mockResolvedValue(
      buildTicket({ status: "assigned" })
    );
    vi.mocked(saveTicketStatus).mockResolvedValue(
      buildTicket({ status: "resolved" })
    );

    await changeTicketStatus(admin, TICKET_ID, { status: "resolved" });

    expect(publishInBackground).not.toHaveBeenCalled();
  });

  it("doesn't publish anything when a ticket is closed", async () => {
    vi.mocked(findTicketForUpdate).mockResolvedValue(
      buildTicket({ status: "resolved", assigneeId: agent.id })
    );
    vi.mocked(saveTicketStatus).mockResolvedValue(
      buildTicket({ status: "closed", assigneeId: agent.id })
    );

    await changeTicketStatus(agent, TICKET_ID, { status: "closed" });

    expect(publishInBackground).not.toHaveBeenCalled();
  });

  it("throws TicketNotFoundError when no ticket is in the user's scope", async () => {
    vi.mocked(findTicketForUpdate).mockResolvedValue(null);

    await expect(
      changeTicketStatus(customer, TICKET_ID, { status: "closed" })
    ).rejects.toThrow(TicketNotFoundError);

    expect(findTicketForUpdate).toHaveBeenCalledWith(manager, TICKET_ID, {
      customerId: customer.id
    });
    expect(saveTicketStatus).not.toHaveBeenCalled();
  });
});
