import { AppDataSource } from "../config.js";
import { Ticket } from "../entities/Ticket.js";
import { TicketMessage } from "../entities/TicketMessage.js";
import { TriageResult } from "../entities/TriageResult.js";

const ticketRepository = AppDataSource.getRepository(Ticket);
const ticketMessageRepository = AppDataSource.getRepository(TicketMessage);
const triageResultRepository = AppDataSource.getRepository(TriageResult);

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

export interface TicketWithDetails {
  ticket: Ticket;
  messages: TicketMessage[];
  triage: TriageResult | null;
}

export async function findTicketById(
  id: string
): Promise<TicketWithDetails | null> {
  const ticket = await ticketRepository.findOneBy({ id });

  if (!ticket) {
    return null;
  }

  const [messages, triage] = await Promise.all([
    ticketMessageRepository.find({
      where: { ticketId: id },
      order: { createdAt: "ASC", id: "ASC" }
    }),
    triageResultRepository.findOneBy({ ticketId: id })
  ]);

  return { ticket, messages, triage };
}
