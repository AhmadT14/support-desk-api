import { ticketAssigned, ticketSlaBreached } from "../bus/events.js";
import { AppDataSource } from "../db/config.js";
import { addToOutbox } from "../db/repositories/outboxRepository.js";
import {
  findBreachedTicketIds,
  lockBreachableTicket,
  saveBreach
} from "../db/repositories/slaRepository.js";
import type { Clock } from "../domain/sla.js";
import { errorMessage } from "../errors/errorMessage.js";
import { pickAgent } from "./assignmentService.js";

export type BreachResult = { kind: "skipped" } | { kind: "breached" };

export function breachTicket(
  ticketId: string,
  clock: Clock
): Promise<BreachResult> {
  const now = clock();

  return AppDataSource.transaction(async (manager): Promise<BreachResult> => {
    const ticket = await lockBreachableTicket(manager, ticketId, now);
    if (!ticket) return { kind: "skipped" };

    const agent = await pickAgent(manager, {
      category: ticket.category,
      language: ticket.language,
      excludeAgentId: ticket.assigneeId
    });
    const newAssigneeId = agent?.id ?? null;

    const saved = await saveBreach(manager, ticketId, now, newAssigneeId);
    if (!saved) return { kind: "skipped" };
    await addToOutbox(
      manager,
      ticketSlaBreached(
        ticketId,
        {
          priority: ticket.priority,
          slaDueAt: ticket.slaDueAt.toISOString(),
          previousAssigneeId: ticket.assigneeId,
          newAssigneeId
        },
        now
      )
    );

    if (newAssigneeId !== null) {
      await addToOutbox(
        manager,
        ticketAssigned(
          ticketId,
          {
            assigneeId: newAssigneeId,
            previousAssigneeId: ticket.assigneeId,
            priority: ticket.priority,
            reason: "sla_breach"
          },
          now
        )
      );
    }
    return { kind: "breached" };
  });
}

export async function runSlaCheck(
  clock: Clock,
  batchSize = 100
): Promise<void> {
  for (;;) {
    const ids = await findBreachedTicketIds(clock(), batchSize);
    let breached = 0;
    for (const id of ids) {
      try {
        const result = await breachTicket(id, clock);
        console.info(`sla: ticket ${id} ${result.kind}`);
        if (result.kind === "breached") breached++;
      } catch (error: unknown) {
        console.error(`sla: ticket ${id} failed:`, errorMessage(error));
      }
    }
    if (ids.length < batchSize || breached === 0) return;
  }
}
