import {
  closeRabbitMq,
  connectRabbitMq,
  publish,
  subscribe
} from "../bus/eventBus.js";
import { ticketAssigned } from "../bus/events.js";
import { AppDataSource } from "../db/config.js";
import { findWaitingTicketsForAgent } from "../db/repositories/assignmentRepository.js";
import {
  assignTicket,
  republishAssigned
} from "../services/assignmentService.js";
import { onShutdown } from "../shutdown.js";

await AppDataSource.initialize();
connectRabbitMq();

onShutdown("assignment", async () => {
  await closeRabbitMq();
  await AppDataSource.destroy();
});

await subscribe("assignment", async (event) => {
  if (event.type === "ticket.triaged") {
    const assigned = await assignTicket(event.ticketId);
    if (assigned.kind === "assigned") {
      await publish(
        ticketAssigned(event.ticketId, {
          assigneeId: assigned.agentId,
          previousAssigneeId: assigned.previousAssigneeId,
          priority: assigned.priority,
          reason: "triaged"
        })
      );
    } else if (assigned.kind === "skipped") {
      await republishAssigned(event.ticketId);
    }
  } else {
    const waitingTicketsIds = await findWaitingTicketsForAgent(
      AppDataSource.manager,
      event.data.assigneeId
    );

    for (const ticketId of waitingTicketsIds) {
      const assigned = await assignTicket(ticketId);
      if (assigned.kind === "assigned") {
        await publish(
          ticketAssigned(ticketId, {
            assigneeId: assigned.agentId,
            previousAssigneeId: assigned.previousAssigneeId,
            priority: assigned.priority,
            reason: "agent_freed"
          })
        );
        break;
      }
      if (assigned.kind === "no_agent") break;
    }
  }
});
