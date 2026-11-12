import { AppDataSource } from "../config.js";
import { Ticket } from "../entities/Ticket.js";
import { TicketMessage } from "../entities/TicketMessage.js";

export function insertTicketWithFirstMessage(input: {
  customerId: number;
  subject: string;
  body: string;
}): Promise<Ticket> {
  return AppDataSource.transaction(async (manager) => {
    const ticket = await manager.save(
      manager.create(Ticket, {
        customerId: input.customerId,
        subject: input.subject,
        source: "api"
      })
    );

    await manager.save(
      manager.create(TicketMessage, {
        ticketId: ticket.id,
        authorId: input.customerId,
        body: input.body
      })
    );

    return ticket;
  });
}
