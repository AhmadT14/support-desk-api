import { publish } from "../bus/eventBus.js";
import { EventOf, ticketTriaged } from "../bus/events.js";
import { Ticket } from "../db/entities/Ticket.js";
import {
  findTicketForTriage,
  findTriageResult,
  saveTriage
} from "../db/repositories/ticketRepository.js";
import { slaDueAt } from "../domain/sla.js";
import { TicketClassifier } from "../triage/classifier.js";
import { maskPersonalData } from "../triage/mask.js";
import { runOnce } from "./idempotencyService.js";

async function republishTriaged(ticket: Ticket): Promise<void> {
  const result = await findTriageResult(ticket.id);
  if (!result || !ticket.slaDueAt) {
    console.warn(
      `triage: ticket ${ticket.id} is ${ticket.status} but has no triage result, skipping`
    );
    return;
  }

  await publish(
    ticketTriaged(ticket.id, {
      category: result.category,
      priority: result.priority,
      language: result.language,
      method: result.method,
      summary: result.summary,
      slaDueAt: ticket.slaDueAt.toISOString()
    })
  );
}

export async function triageTicket(
  classifier: TicketClassifier,
  event: EventOf<"ticket.created">
): Promise<void> {
  const found = await findTicketForTriage(event.ticketId);
  if (!found) {
    console.warn(`triage: ticket ${event.ticketId} not found, skipping`);
    return;
  }

  if (found.ticket.status !== "new") {
    await republishTriaged(found.ticket);
    return;
  }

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

  const saved = await runOnce("triage", event.id, (manager) =>
    saveTriage(manager, found.ticket, triage, latencyMs)
  );
  if (!saved) return;

  await publish(
    ticketTriaged(found.ticket.id, {
      category: triage.category,
      priority: triage.priority,
      language: triage.language,
      method: triage.method,
      summary: triage.summary,
      slaDueAt: slaDueAt(found.ticket.createdAt, triage.priority).toISOString()
    })
  );
}
