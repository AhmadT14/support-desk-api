import { AuthUser } from "../api/auth/jwt.js";
import { Ticket } from "../db/entities/Ticket.js";
import { insertTicketWithFirstMessage } from "../db/repositories/ticketRepository.js";
import { CreateTicketBody } from "../domain/schemas.js";

export function createTicket(
  user: AuthUser,
  body: CreateTicketBody
): Promise<Ticket> {
  return insertTicketWithFirstMessage({
    customerId: user.id,
    subject: body.subject,
    body: body.body
  });
}
