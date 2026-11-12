import type { AuthUser } from "../api/auth/jwt.js";
import type { Ticket } from "../db/entities/Ticket.js";
import {
  findTicketById,
  insertTicketWithFirstMessage
} from "../db/repositories/ticketRepository.js";
import {
  ticketMessageResponseSchema,
  TicketResponse,
  ticketResponseSchema,
  triageResultResponseSchema,
  type CreateTicketBody,
  type TicketDetailsResponse
} from "../domain/schemas.js";
import { TicketNotFoundError } from "../errors/appErrors.js";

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

function canViewTicket(user: AuthUser, ticket: Ticket): boolean {
  switch (user.role) {
    case "admin":
      return true;
    case "agent":
      return ticket.assigneeId === user.id;
    case "customer":
      return ticket.customerId === user.id;
  }
}

export async function getTicket(
  user: AuthUser,
  id: string
): Promise<TicketDetailsResponse> {
  const found = await findTicketById(id);

  if (!found || !canViewTicket(user, found.ticket)) {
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
