import { EventOf, ticketTriaged } from "../bus/events.js";
import { addToOutbox } from "../db/repositories/outboxRepository.js";
import {
  findTicketForTriage,
  saveTriage
} from "../db/repositories/ticketRepository.js";
import { slaDueAt } from "../domain/sla.js";
import { TicketClassifier } from "../triage/classifier.js";
import { maskPersonalData } from "../triage/mask.js";
import { runOnce } from "./idempotencyService.js";

export async function triageTicket(
  classifier: TicketClassifier,
  event: EventOf<"ticket.created">
): Promise<void> {
  const found = await findTicketForTriage(event.ticketId);
  if (!found) {
    console.warn(`triage: ticket ${event.ticketId} not found, skipping`);
    return;
  }

  if (found.ticket.status !== "new") return;

  const startedAt = performance.now();
  const classified = await classifier.classify({
    ticketId: found.ticket.id,
    subject: found.ticket.subject,
    body: found.body
  });
  const latencyMs = Math.round(performance.now() - startedAt);
  const triage = {
    ...classified,
    summary: maskPersonalData(classified.summary)
  };

  await runOnce("triage", event.id, async (manager) => {
    await saveTriage(manager, found.ticket, triage, latencyMs);
    await addToOutbox(
      manager,
      ticketTriaged(found.ticket.id, {
        category: triage.category,
        priority: triage.priority,
        language: triage.language,
        method: triage.method,
        summary: triage.summary,
        slaDueAt: slaDueAt(
          found.ticket.createdAt,
          triage.priority
        ).toISOString()
      })
    );
  });
}
