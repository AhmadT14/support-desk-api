import type { AuthUser } from "../api/auth/jwt.js";
import {
  findTicketById,
  findTickets,
  insertTicketMessage,
  insertTicketWithFirstMessage,
  updateTicketStatus,
  type TicketFilter,
  type TicketScope
} from "../db/repositories/ticketRepository.js";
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

export async function createTicket(
  user: AuthUser,
  body: CreateTicketBody
): Promise<TicketResponse> {
  const ticket = await insertTicketWithFirstMessage({
    customerId: user.id,
    subject: body.subject,
    body: body.body
  });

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
  if (user.role === "admin") {
    throw new TicketNotFoundError();
  }

  const result = await insertTicketMessage({
    ticketId,
    authorId: user.id,
    body: body.body,
    scope: ticketScope(user)
  });

  switch (result.outcome) {
    case "ticket_not_found":
      throw new TicketNotFoundError();
    case "ticket_closed":
      throw new InvalidStatusChangeError(
        "A closed ticket can't receive messages"
      );
    case "created":
      return ticketMessageResponseSchema.parse(result.message);
  }
}

export async function changeTicketStatus(
  user: AuthUser,
  ticketId: string,
  body: ChangeTicketStatusBody
): Promise<TicketResponse> {
  const result = await updateTicketStatus({
    ticketId,
    status: body.status,
    scope: ticketScope(user)
  });

  switch (result.outcome) {
    case "ticket_not_found":
      throw new TicketNotFoundError();
    case "invalid_status_change":
      throw new InvalidStatusChangeError(
        `A ticket can't go from ${result.currentStatus} to ${body.status}`
      );
    case "updated":
      // TODO: publish ticket.resolved when the status is "resolved"
      // (the event bus isn't built yet)
      return ticketResponseSchema.parse(result.ticket);
  }
}
