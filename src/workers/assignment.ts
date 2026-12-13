import { closeRabbitMq, connectRabbitMq, subscribe } from "../bus/eventBus.js";
import { AppDataSource } from "../db/config.js";
import {
  assignNextWaitingTicket,
  assignTicket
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
    const result = await assignTicket(event.ticketId, "triaged");
    console.info(`assignment: ticket ${event.ticketId} ${result.kind}`);
    return;
  }

  const result = await assignNextWaitingTicket(event.data.assigneeId);
  console.info(
    `assignment: agent ${String(event.data.assigneeId)} freed, ${result ? result.kind : "no waiting ticket"}`
  );
});

console.info("assignment: worker started");
