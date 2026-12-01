import { EntityManager, IsNull } from "typeorm";
import { AppDataSource } from "../config.js";
import {
  Category,
  Language,
  Priority,
  TicketStatus
} from "../../domain/enums.js";
import { Ticket } from "../entities/Ticket.js";
import { User } from "../entities/User.js";

export interface BreachableTicket {
  id: string;
  status: TicketStatus;
  assigneeId: number | null;
  slaDueAt: Date;
  category: Category;
  priority: Priority;
  language: Language;
}

export async function findBreachedTicketIds(
  now: Date,
  limit = 100
): Promise<string[]> {
  const rows = await AppDataSource.query<{ id: string }[]>(
    `
    SELECT id FROM tickets
WHERE "status" IN ('triaged', 'assigned') AND "slaBreachedAt" IS NULL AND "firstAgentReplyAt" IS NULL AND "slaDueAt" < $1
ORDER BY "slaDueAt"
LIMIT $2
`,
    [now, limit]
  );

  return rows.map((row) => row.id);
}

export async function lockBreachableTicket(
  manager: EntityManager,
  ticketId: string,
  now: Date
): Promise<BreachableTicket | null> {
  const rows = await manager.query<BreachableTicket[]>(
    `SELECT t.id, t.status, t."assigneeId", t."slaDueAt", r.category, r.priority, r.language
     FROM tickets t
     JOIN triage_results r ON r."ticketId" = t.id
     WHERE t.id = $1
       AND t."status" IN ('triaged', 'assigned')
       AND t."slaBreachedAt" IS NULL
       AND t."firstAgentReplyAt" IS NULL
       AND t."slaDueAt" < $2
     FOR UPDATE OF t`,
    [ticketId, now]
  );

  return rows[0] ?? null;
}

export async function saveBreach(
  manager: EntityManager,
  ticketId: string,
  now: Date,
  agentId: number | null
): Promise<boolean> {
  const result = await manager.update(
    Ticket,
    { id: ticketId, slaBreachedAt: IsNull() },
    {
      slaBreachedAt: now,
      updatedAt: now,
      ...(agentId !== null
        ? { assigneeId: agentId, status: "assigned" as const }
        : {})
    }
  );

  if (result.affected !== 1) return false;

  if (agentId !== null) {
    await manager.update(User, { id: agentId }, { lastAssignedAt: now });
  }

  return true;
}
