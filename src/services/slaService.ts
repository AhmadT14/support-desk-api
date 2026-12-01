import { errorMessage, publish } from "../bus/eventBus.js";
import { ticketAssigned, ticketSlaBreached } from "../bus/events.js";
import { AppDataSource } from "../db/config.js";
import {
  findBreachedTicketIds,
  lockBreachableTicket,
  saveBreach
} from "../db/repositories/slaRepository.js";
import type { Priority } from "../domain/enums.js";
import type { Clock } from "../domain/sla.js";
import { pickAgent } from "./assignmentService.js";

export type BreachResult =
  | { kind: "skipped" }
  | {
      kind: "breached";
      priority: Priority;
      slaDueAt: Date;
      previousAssigneeId: number | null;
      newAssigneeId: number | null;
    };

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

    return {
      kind: "breached",
      priority: ticket.priority,
      slaDueAt: ticket.slaDueAt,
      previousAssigneeId: ticket.assigneeId,
      newAssigneeId
    };
  });
}

export async function runSlaCheck(clock: Clock): Promise<void> {
  const ids = await findBreachedTicketIds(clock());

  for (const id of ids) {
    try {
      const result = await breachTicket(id, clock);
      if (result.kind === "skipped") continue;

      await publish(
        ticketSlaBreached(id, {
          priority: result.priority,
          slaDueAt: result.slaDueAt.toISOString(),
          previousAssigneeId: result.previousAssigneeId,
          newAssigneeId: result.newAssigneeId
        })
      );

      if (result.newAssigneeId !== null) {
        await publish(
          ticketAssigned(id, {
            assigneeId: result.newAssigneeId,
            previousAssigneeId: result.previousAssigneeId,
            priority: result.priority,
            reason: "sla_breach"
          })
        );
      }
    } catch (error: unknown) {
      console.error(`sla: ticket ${id} failed:`, errorMessage(error));
    }
  }
}
