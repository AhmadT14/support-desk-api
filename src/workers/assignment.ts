import { closeRabbitMq, connectRabbitMq, subscribe } from "../bus/eventBus.js";
import { AppDataSource } from "../db/config.js";
import { findWaitingTicketsForAgent } from "../db/repositories/assignmentRepository.js";
import { assignTicket } from "../services/assignmentService.js";
import { onShutdown } from "../shutdown.js";

await AppDataSource.initialize();
connectRabbitMq();

onShutdown("assignment", async () => {
  await closeRabbitMq();
  await AppDataSource.destroy();
});

await subscribe("assignment", async (event) => {
  if (event.type === "ticket.triaged") {
    await assignTicket(event.ticketId, "triaged");
    return;
  }

  const waitingTicketIds = await findWaitingTicketsForAgent(
    AppDataSource.manager,
    event.data.assigneeId
  );
  for (const ticketId of waitingTicketIds) {
    const result = await assignTicket(ticketId, "agent_freed");
    if (result.kind !== "skipped") break;
  }
});
