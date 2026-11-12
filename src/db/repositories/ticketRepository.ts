import { IsNull, type FindOptionsWhere } from "typeorm";
import type {
  Priority,
  RequestableTicketStatus,
  TicketStatus
} from "../../domain/enums.js";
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

export interface TicketScope {
  customerId?: number;
  assigneeId?: number;
}

function scopeToWhere(scope: TicketScope): FindOptionsWhere<Ticket> {
  const where: FindOptionsWhere<Ticket> = {};

  if (scope.customerId !== undefined) where.customerId = scope.customerId;
  if (scope.assigneeId !== undefined) where.assigneeId = scope.assigneeId;

  return where;
}

export async function findTicketById(
  id: string,
  scope: TicketScope = {}
): Promise<TicketWithDetails | null> {
  const ticket = await ticketRepository.findOneBy({
    ...scopeToWhere(scope),
    id
  });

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

export interface TicketFilter extends TicketScope {
  status?: TicketStatus;
  priority?: Priority;
  page: number;
  limit: number;
}

export function findTickets(filter: TicketFilter): Promise<[Ticket[], number]> {
  const where = scopeToWhere(filter);

  if (filter.status) where.status = filter.status;
  if (filter.priority) where.priority = filter.priority;

  return ticketRepository.findAndCount({
    where,
    order: { createdAt: "DESC" },
    skip: (filter.page - 1) * filter.limit,
    take: filter.limit
  });
}

export type InsertTicketMessageResult =
  | { outcome: "ticket_not_found" }
  | { outcome: "ticket_closed" }
  | { outcome: "created"; message: TicketMessage };

export function insertTicketMessage(input: {
  ticketId: string;
  authorId: number;
  body: string;
  scope: TicketScope;
}): Promise<InsertTicketMessageResult> {
  return AppDataSource.transaction(
    async (manager): Promise<InsertTicketMessageResult> => {
      const ticket = await manager.findOne(Ticket, {
        where: { ...scopeToWhere(input.scope), id: input.ticketId },
        lock: { mode: "pessimistic_write" }
      });

      if (!ticket) {
        return { outcome: "ticket_not_found" };
      }

      if (ticket.status === "closed") {
        return { outcome: "ticket_closed" };
      }

      const message = await manager.save(
        manager.create(TicketMessage, {
          ticketId: ticket.id,
          authorId: input.authorId,
          body: input.body
        })
      );

      if (ticket.assigneeId === input.authorId) {
        await manager.update(
          Ticket,
          { id: ticket.id, firstAgentReplyAt: IsNull() },
          { firstAgentReplyAt: () => "now()" }
        );
      }

      return { outcome: "created", message };
    }
  );
}

const REQUIRED_CURRENT_STATUS: Record<RequestableTicketStatus, TicketStatus> = {
  resolved: "assigned",
  closed: "resolved"
};

export type UpdateTicketStatusResult =
  | { outcome: "ticket_not_found" }
  | { outcome: "invalid_status_change"; currentStatus: TicketStatus }
  | { outcome: "updated"; ticket: Ticket };

export function updateTicketStatus(input: {
  ticketId: string;
  status: RequestableTicketStatus;
  scope: TicketScope;
}): Promise<UpdateTicketStatusResult> {
  return AppDataSource.transaction(
    async (manager): Promise<UpdateTicketStatusResult> => {
      const ticket = await manager.findOne(Ticket, {
        where: { ...scopeToWhere(input.scope), id: input.ticketId },
        lock: { mode: "pessimistic_write" }
      });

      if (!ticket) {
        return { outcome: "ticket_not_found" };
      }

      if (ticket.status !== REQUIRED_CURRENT_STATUS[input.status]) {
        return {
          outcome: "invalid_status_change",
          currentStatus: ticket.status
        };
      }

      ticket.status = input.status;
      const updatedTicket = await manager.save(ticket);

      return { outcome: "updated", ticket: updatedTicket };
    }
  );
}
