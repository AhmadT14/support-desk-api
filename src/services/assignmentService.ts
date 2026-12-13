import { EntityManager } from "typeorm";
import { EventOf, ticketAssigned } from "../bus/events.js";
import { AppDataSource } from "../db/config.js";
import {
  AgentForAssignment,
  countOpenTickets,
  findAgentForAssignment,
  findAssignableWaitingTicketIds,
  findTriagedTicketForAssignment,
  findWaitingTicketsForAgent,
  saveAssignment
} from "../db/repositories/assignmentRepository.js";
import { Category, Language } from "../domain/enums.js";
import { addToOutbox } from "../db/repositories/outboxRepository.js";
import { Clock, systemClock } from "../domain/sla.js";
import { errorMessage } from "../errors/errorMessage.js";

export type AssignReason = EventOf<"ticket.assigned">["data"]["reason"];

export type AssignResult =
  | { kind: "skipped" }
  | { kind: "no_agent" }
  | { kind: "assigned"; agentId: number };

export function assignTicket(
  ticketId: string,
  reason: AssignReason,
  clock: Clock = systemClock
): Promise<AssignResult> {
  const now = clock();
  return AppDataSource.transaction(async (manager): Promise<AssignResult> => {
    const ticket = await findTriagedTicketForAssignment(manager, ticketId);

    if (!ticket) return { kind: "skipped" };

    const chosen = await pickAgent(manager, {
      category: ticket.category,
      language: ticket.language,
      excludeAgentId: null
    });

    if (!chosen) return { kind: "no_agent" };

    await saveAssignment(manager, ticketId, chosen.id, now);
    await addToOutbox(
      manager,
      ticketAssigned(
        ticketId,
        {
          assigneeId: chosen.id,
          previousAssigneeId: ticket.assigneeId,
          priority: ticket.priority,
          reason
        },
        now
      )
    );
    return { kind: "assigned", agentId: chosen.id };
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

export async function assignWaitingTickets(
  now: Date,
  batchSize = 100
): Promise<void> {
  for (;;) {
    const ids = await findAssignableWaitingTicketIds(
      new Date(now.getTime() - 60_000),
      batchSize
    );
    let assigned = 0;
    for (const id of ids) {
      try {
        const result = await assignTicket(id, "sweeper", () => now);
        console.info(`sweeper: ticket ${id} ${result.kind}`);
        if (result.kind === "assigned") assigned++;
      } catch (error: unknown) {
        console.error(`sweeper: ticket ${id} failed:`, errorMessage(error));
      }
    }
    if (ids.length < batchSize || assigned === 0) return;
  }
}

export async function assignNextWaitingTicket(
  agentId: number,
  clock: Clock = systemClock
): Promise<AssignResult | null> {
  const ids = await findWaitingTicketsForAgent(AppDataSource.manager, agentId);
  for (const id of ids) {
    const result = await assignTicket(id, "agent_freed", clock);
    if (result.kind !== "skipped") return result;
  }
  return null;
}
