import { publish } from "../bus/eventBus.js";
import { ticketAssigned } from "../bus/events.js";
import { AppDataSource } from "../db/config.js";
import {
  AgentForAssignment,
  countOpenTickets,
  findAgentForAssignment,
  findAssignedTicket,
  findTriagedTicketForAssignment,
  saveAssignment
} from "../db/repositories/assignmentRepository.js";
import { Priority } from "../domain/enums.js";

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
  excludeAgentId?: number
): Promise<AssignResult> {
  return AppDataSource.transaction(async (manager): Promise<AssignResult> => {
    const ticket = await findTriagedTicketForAssignment(manager, ticketId);
    if (!ticket) return { kind: "skipped" };

    const agents = await findAgentForAssignment(manager, {
      category: ticket.category,
      language: ticket.language,
      excludeAgentId: excludeAgentId ?? null
    });

    if (agents.length === 0) return { kind: "no_agent" };

    const agentIds = agents.map((agent) => agent.id);

    const openTickets = await countOpenTickets(manager, agentIds);

    const counts = new Map(
      openTickets.map((row) => [row.assigneeId, row.openTickets])
    );

    const freeAgents = agents.filter(
      (agent) => (counts.get(agent.id) ?? 0) < agent.maxOpenTickets
    );

    if (freeAgents.length === 0) return { kind: "no_agent" };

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
    if (!chosen) return { kind: "no_agent" };

    await saveAssignment(manager, ticketId, chosen.id);
    return {
      kind: "assigned",
      agentId: chosen.id,
      previousAssigneeId: ticket.assigneeId,
      priority: ticket.priority
    };
  });
}

export async function republishAssigned(ticketId: string): Promise<void> {
  const ticket = await findAssignedTicket(ticketId);
  if (!ticket) {
    console.warn(
      "assignment: ticket ${ticketId} is not assigned, nothing to republish"
    );
    return;
  }
  await publish(
    ticketAssigned(ticketId, {
      assigneeId: ticket.assigneeId,
      previousAssigneeId: null,
      priority: ticket.priority,
      reason: "triaged"
    })
  );
}
