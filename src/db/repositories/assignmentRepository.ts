import type { EntityManager } from "typeorm";
import type { Category, Language, Priority } from "../../domain/enums.js";
import { Ticket } from "../entities/Ticket.js";
import { User } from "../entities/User.js";
import { AppDataSource } from "../config.js";

const ticketRepository = AppDataSource.getRepository(Ticket);

export interface TicketForAssignment {
  id: string;
  assigneeId: number | null;
  category: Category;
  priority: Priority;
  language: Language;
}

export interface AgentForAssignment {
  id: number;
  maxOpenTickets: number;
  lastAssignedAt: Date | null;
}

export interface OpenTickets {
  assigneeId: number;
  openTickets: number;
}

export interface AssignedTicket {
  assigneeId: number;
  priority: Priority;
}

export async function findTriagedTicketForAssignment(
  manager: EntityManager,
  ticketId: string
): Promise<TicketForAssignment | null> {
  const rows = await manager.query<TicketForAssignment[]>(
    `SELECT t."id", t."assigneeId", r."category", r."priority", r."language"
     FROM "tickets" t
     JOIN "triage_results" r ON r."ticketId" = t."id"
     WHERE t."id" = $1 AND t."status" = 'triaged'
     FOR UPDATE OF t`,
    [ticketId]
  );

  return rows[0] ?? null;
}

export async function findAgentForAssignment(
  manager: EntityManager,
  input: {
    category: Category;
    language: Language;
    excludeAgentId: number | null;
  }
): Promise<AgentForAssignment[]> {
  const rows = await manager.query<AgentForAssignment[]>(
    `SELECT u.id, u."maxOpenTickets", u."lastAssignedAt"
    FROM users u
    JOIN agent_skills s ON s."agentId" = u.id
    WHERE u.role = 'agent'
    AND s.category = $1 AND s.language = $2
    AND u.id IS DISTINCT FROM $3   
    ORDER BY u.id
    FOR UPDATE OF u`,
    [input.category, input.language, input.excludeAgentId]
  );

  return rows;
}

export async function countOpenTickets(
  manager: EntityManager,
  agentIds: number[]
): Promise<OpenTickets[]> {
  const rows = await manager
    .createQueryBuilder(Ticket, "t")
    .select("t.assigneeId", "assigneeId")
    .addSelect("count(*)::int", "openTickets")
    .where("t.assigneeId IN (:...agentIds)", { agentIds })
    .andWhere("t.status = 'assigned'")
    .groupBy("t.assigneeId")
    .getRawMany<{ assigneeId: number; openTickets: number }>();
  return rows;
}

export async function saveAssignment(
  manager: EntityManager,
  ticketId: string,
  agentId: number
): Promise<void> {
  await manager.update(
    Ticket,
    { id: ticketId },
    { assigneeId: agentId, status: "assigned" }
  );
  await manager.update(
    User,
    { id: agentId },
    { lastAssignedAt: () => "now()" }
  );
}

export async function findWaitingTicketsForAgent(
  manager: EntityManager,
  agentId: number,
  limit = 5
): Promise<string[]> {
  const rows = await manager.query<{ id: string }[]>(
    `SELECT t.id
FROM tickets t
JOIN triage_results r ON r."ticketId" = t.id
JOIN agent_skills s ON s.category = r.category AND s.language = r.language
WHERE t.status = 'triaged' AND s."agentId" = $1
ORDER BY t.priority DESC, t."createdAt"
LIMIT $2`,
    [agentId, limit]
  );
  return rows.map((row) => row.id);
}

export async function findAssignedTicket(
  ticketId: string
): Promise<AssignedTicket | null> {
  const ticket = await ticketRepository.findOne({
    select: { id: true, assigneeId: true, priority: true },
    where: { id: ticketId, status: "assigned" }
  });
  if (!ticket || ticket.assigneeId === null || ticket.priority === null) {
    return null;
  }
  return { assigneeId: ticket.assigneeId, priority: ticket.priority };
}

export async function findWaitingTicketIds(
  olderThan: Date,
  limit = 100
): Promise<string[]> {
  const rows = await AppDataSource.query<{ id: string }[]>(
    `SELECT id FROM tickets
WHERE status = 'triaged' AND "updatedAt" < $1
ORDER BY priority DESC, "createdAt"
LIMIT $2`,
    [olderThan, limit]
  );
  return rows.map((row) => row.id);
}
