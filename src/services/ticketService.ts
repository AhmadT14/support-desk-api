import type { AuthUser } from "../auth/jwt.js";
import { findOrCreateDiscordCustomer } from "../db/repositories/userRepository.js";
import {
  findNewUnPublishedTickets,
  findTicketById,
  findTicketBySourceRef,
  findTicketForUpdate,
  findTickets,
  insertDiscordTicket,
  insertTicket,
  insertTicketMessage,
  markCreatedEventPublished,
  markFirstAgentReply,
  saveTicketStatus,
  type TicketFilter,
  type TicketScope
} from "../db/repositories/ticketRepository.js";
import { AppDataSource } from "../db/config.js";
import type { RequestableTicketStatus, TicketStatus } from "../domain/enums.js";
import {
  ticketMessageResponseSchema,
  ticketResponseSchema,
  triageResultResponseSchema,
  type ChangeTicketStatusBody,
  type CreateTicketBody,
  type CreateTicketMessageBody,
  type TicketDetailsResponse,
  type TicketListResponse,
  type TicketMessageResponse,
  type TicketQuery,
  type TicketResponse
} from "../domain/schemas.js";
import {
  InvalidStatusChangeError,
  TicketNotFoundError
} from "../errors/appErrors.js";
import {
  errorMessage,
  publish,
  publishInBackground,
  isKnownDown
} from "../bus/eventBus.js";
import { ticketCreated, ticketResolved } from "../bus/events.js";
import type { Ticket } from "../db/entities/Ticket.js";

function ticketCreatedEvent(ticket: Ticket) {
  return ticketCreated(ticket.id, {
    customerId: ticket.customerId,
    source: ticket.source
  });
}

function publishTicketCreated(ticket: Ticket): void {
  publishInBackground(ticketCreatedEvent(ticket), () =>
    markCreatedEventPublished(ticket.id)
  );
}

export async function republishUnconfirmedTickets(): Promise<void> {
  const tickets = await findNewUnPublishedTickets();
  for (const ticket of tickets) {
    if (isKnownDown()) break;
    try {
      await publish(ticketCreatedEvent(ticket));
      await markCreatedEventPublished(ticket.id);
    } catch (error: unknown) {
      console.error(`publish failed for ${ticket.id}:`, errorMessage(error));
    }
  }
}

export async function createTicket(
  user: AuthUser,
  body: CreateTicketBody
): Promise<TicketResponse> {
  const ticket = await AppDataSource.transaction(async (manager) => {
    const created = await insertTicket(manager, {
      customerId: user.id,
      subject: body.subject,
      source: "api"
    });

    await insertTicketMessage(manager, {
      ticketId: created.id,
      authorId: user.id,
      body: body.body
    });

    return created;
  });

  publishTicketCreated(ticket);

  return ticketResponseSchema.parse(ticket);
}

export interface DiscordTicketInput {
  discordUserId: string;
  interactionId: string;
  interactionToken: string;
  subject: string;
  body: string;
}

export async function createDiscordTicket(
  input: DiscordTicketInput
): Promise<TicketResponse> {
  const { ticket, isNew } = await AppDataSource.transaction(async (manager) => {
    const customer = await findOrCreateDiscordCustomer(
      manager,
      input.discordUserId
    );

    const created = await insertDiscordTicket(manager, {
      customerId: customer.id,
      subject: input.subject,
      sourceRef: input.interactionId,
      discordToken: input.interactionToken
    });

    if (!created) {
      return {
        ticket: await findTicketBySourceRef(manager, input.interactionId),
        isNew: false
      };
    }

    await insertTicketMessage(manager, {
      ticketId: created.id,
      authorId: customer.id,
      body: input.body
    });

    return { ticket: created, isNew: true };
  });

  if (isNew) {
    publishTicketCreated(ticket);
  }

  return ticketResponseSchema.parse(ticket);
}

function ticketScope(user: AuthUser): TicketScope {
  switch (user.role) {
    case "admin":
      return {};
    case "agent":
      return { assigneeId: user.id };
    case "customer":
      return { customerId: user.id };
  }
}

export async function getTicket(
  user: AuthUser,
  id: string
): Promise<TicketDetailsResponse> {
  const found = await findTicketById(id, ticketScope(user));

  if (!found) {
    throw new TicketNotFoundError();
  }

  const ticketRespons: TicketDetailsResponse = {
    ...ticketResponseSchema.parse(found.ticket),
    messages: found.messages.map((message) =>
      ticketMessageResponseSchema.parse(message)
    ),
    triage: found.triage ? triageResultResponseSchema.parse(found.triage) : null
  };
  return ticketRespons;
}

export async function getTickets(
  user: AuthUser,
  query: TicketQuery
): Promise<TicketListResponse> {
  const filter: TicketFilter = {
    ...ticketScope(user),
    page: query.page,
    limit: query.limit
  };

  if (query.status) {
    filter.status = query.status;
  }

  if (query.priority) {
    filter.priority = query.priority;
  }

  const [tickets, total] = await findTickets(filter);

  return {
    items: tickets.map((ticket) => ticketResponseSchema.parse(ticket)),
    page: query.page,
    limit: query.limit,
    total
  };
}

export async function createTicketMessage(
  user: AuthUser,
  ticketId: string,
  body: CreateTicketMessageBody
): Promise<TicketMessageResponse> {
  const message = await AppDataSource.transaction(async (manager) => {
    const ticket = await findTicketForUpdate(
      manager,
      ticketId,
      ticketScope(user)
    );

    if (!ticket) {
      throw new TicketNotFoundError();
    }

    if (ticket.status === "closed") {
      throw new InvalidStatusChangeError(
        "A closed ticket can't receive messages"
      );
    }

    const created = await insertTicketMessage(manager, {
      ticketId,
      authorId: user.id,
      body: body.body
    });

    if (ticket.assigneeId === user.id) {
      await markFirstAgentReply(manager, ticketId);
    }

    return created;
  });

  return ticketMessageResponseSchema.parse(message);
}

const REQUIRED_CURRENT_STATUS: Record<RequestableTicketStatus, TicketStatus> = {
  resolved: "assigned",
  closed: "resolved"
};

export async function changeTicketStatus(
  user: AuthUser,
  ticketId: string,
  body: ChangeTicketStatusBody
): Promise<TicketResponse> {
  const updatedTicket = await AppDataSource.transaction(async (manager) => {
    const ticket = await findTicketForUpdate(
      manager,
      ticketId,
      ticketScope(user)
    );

    if (!ticket) {
      throw new TicketNotFoundError();
    }

    if (ticket.status !== REQUIRED_CURRENT_STATUS[body.status]) {
      throw new InvalidStatusChangeError(
        `A ticket can't go from ${ticket.status} to ${body.status}`
      );
    }

    return saveTicketStatus(manager, ticket, body.status);
  });

  if (body.status === "resolved" && updatedTicket.assigneeId !== null) {
    publishInBackground(
      ticketResolved(updatedTicket.id, {
        assigneeId: updatedTicket.assigneeId
      })
    );
  }

  return ticketResponseSchema.parse(updatedTicket);
}
