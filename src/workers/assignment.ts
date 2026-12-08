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
    await assignTicket(event.ticketId, "triaged");
    return;
  }

  await assignNextWaitingTicket(event.data.assigneeId);
});
