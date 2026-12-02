import { EntityManager } from "typeorm";
import { errorMessage } from "../bus/eventBus.js";
import { EventOf, ticketAssigned } from "../bus/events.js";
import { AppDataSource } from "../db/config.js";
import {
  AgentForAssignment,
  countOpenTickets,
  findAgentForAssignment,
  findTriagedTicketForAssignment,
  findWaitingTicketIds,
  saveAssignment
} from "../db/repositories/assignmentRepository.js";
import { Category, Language, Priority } from "../domain/enums.js";
import { addToOutbox } from "../db/repositories/outboxRepository.js";

export type AssignReason = EventOf<"ticket.assigned">["data"]["reason"];

export type AssignResult =
  | { kind: "skipped" }
  | { kind: "no_agent" }
  | {
      kind: "assigned";
      agentId: number;
      previousAssigneeId: number | null;
      priority: Priority;
    };
export function assignTicket(
  ticketId: string,
  reason: AssignReason
): Promise<AssignResult> {
  return AppDataSource.transaction(async (manager): Promise<AssignResult> => {
    const ticket = await findTriagedTicketForAssignment(manager, ticketId);

    if (!ticket) return { kind: "skipped" };

    const chosen = await pickAgent(manager, {
      category: ticket.category,
      language: ticket.language,
      excludeAgentId: null
    });

    if (!chosen) return { kind: "no_agent" };

    await saveAssignment(manager, ticketId, chosen.id);
    await addToOutbox(
      manager,
      ticketAssigned(ticketId, {
        assigneeId: chosen.id,
        previousAssigneeId: ticket.assigneeId,
        priority: ticket.priority,
        reason
      })
    );
    return {
      kind: "assigned",
      agentId: chosen.id,
      previousAssigneeId: ticket.assigneeId,
      priority: ticket.priority
    };
  });
}

export async function pickAgent(
  manager: EntityManager,
  input: {
    category: Category;
    language: Language;
    excludeAgentId: number | null;
  }
): Promise<AgentForAssignment | null> {
  const agents = await findAgentForAssignment(manager, {
    category: input.category,
    language: input.language,
    excludeAgentId: input.excludeAgentId
  });

  if (agents.length === 0) return null;

  const agentIds = agents.map((agent) => agent.id);

  const openTickets = await countOpenTickets(manager, agentIds);

  const counts = new Map(
    openTickets.map((row) => [row.assigneeId, row.openTickets])
  );

  const freeAgents = agents.filter(
    (agent) => (counts.get(agent.id) ?? 0) < agent.maxOpenTickets
  );

  if (freeAgents.length === 0) return null;

  const openOf = (agent: AgentForAssignment) => counts.get(agent.id) ?? 0;

  const [chosen] = freeAgents.sort((a, b) => {
    if (openOf(a) !== openOf(b)) return openOf(a) - openOf(b);

    if (a.lastAssignedAt === null || b.lastAssignedAt === null) {
      if (a.lastAssignedAt !== b.lastAssignedAt) {
        return a.lastAssignedAt === null ? -1 : 1;
      }
    } else if (a.lastAssignedAt.getTime() !== b.lastAssignedAt.getTime()) {
      return a.lastAssignedAt.getTime() - b.lastAssignedAt.getTime();
    }

    return a.id - b.id;
  });
  return chosen ?? null;
}

export async function assignWaitingTickets(now: Date): Promise<void> {
  const ids = await findWaitingTicketIds(new Date(now.getTime() - 60_000));
  for (const id of ids) {
    try {
      await assignTicket(id, "sweeper");
    } catch (error: unknown) {
      console.error(`sweeper: ticket ${id} failed:`, errorMessage(error));
    }
  }
}
