import { v5 as uuidv5 } from "uuid";
import { z } from "zod";
import {
  CATEGORIES,
  LANGUAGES,
  METHODS,
  PRIORITIES,
  SOURCES,
  TicketEventTypes
} from "../domain/enums.js";
import { SUMMARY_MAX_LENGTH } from "../domain/constants.js";

const EVENT_ID_NAMESPACE = "3b8f1d2e-7c4a-4e9b-a6d5-2f0c8e1b9a74";

const base = <T extends TicketEventTypes>(type: T) => ({
  id: z.uuid(),
  type: z.literal(type),
  version: z.literal(1),
  occurredAt: z.iso.datetime(),
  ticketId: z.uuid()
});

const defineEvent = <T extends TicketEventTypes, S extends z.ZodRawShape>(
  type: T,
  data: S
) => ({
  publish: z.strictObject({ ...base(type), data: z.strictObject(data) }),
  consume: z.object({ ...base(type), data: z.object(data) })
});

export const TicketCreated = defineEvent("ticket.created", {
  customerId: z.int(),
  source: z.enum(SOURCES)
});

export const TicketTriaged = defineEvent("ticket.triaged", {
  category: z.enum(CATEGORIES),
  priority: z.enum(PRIORITIES),
  language: z.enum(LANGUAGES),
  method: z.enum(METHODS),
  summary: z.string().max(SUMMARY_MAX_LENGTH),
  slaDueAt: z.iso.datetime()
});

export const TicketAssigned = defineEvent("ticket.assigned", {
  assigneeId: z.int(),
  previousAssigneeId: z.int().nullable(),
  priority: z.enum(PRIORITIES),
  reason: z.enum(["triaged", "agent_freed", "sla_breach", "sweeper"])
});

export const TicketResolved = defineEvent("ticket.resolved", {
  assigneeId: z.int()
});

export const TicketSlaBreached = defineEvent("ticket.sla_breached", {
  priority: z.enum(PRIORITIES),
  slaDueAt: z.iso.datetime(),
  previousAssigneeId: z.int().nullable(),
  newAssigneeId: z.int().nullable()
});

export const eventSchemas = {
  "ticket.created": TicketCreated,
  "ticket.triaged": TicketTriaged,
  "ticket.assigned": TicketAssigned,
  "ticket.resolved": TicketResolved,
  "ticket.sla_breached": TicketSlaBreached
} satisfies Record<
  TicketEventTypes,
  { publish: z.ZodType; consume: z.ZodType }
>;

export type EventOf<T extends TicketEventTypes> = z.infer<
  (typeof eventSchemas)[T]["publish"]
>;

export type TicketEvent = {
  [K in TicketEventTypes]: EventOf<K>;
}[TicketEventTypes];

function envelope<T extends TicketEventTypes, D>(
  type: T,
  idName: string,
  ticketId: string,
  data: D,
  now: Date
) {
  return {
    id: uuidv5(idName, EVENT_ID_NAMESPACE),
    type,
    version: 1 as const,
    occurredAt: now.toISOString(),
    ticketId,
    data
  };
}

export function ticketCreated(
  ticketId: string,
  data: EventOf<"ticket.created">["data"],
  now: Date = new Date()
): EventOf<"ticket.created"> {
  return envelope(
    "ticket.created",
    `ticket.created:${ticketId}`,
    ticketId,
    data,
    now
  );
}

export function ticketTriaged(
  ticketId: string,
  data: EventOf<"ticket.triaged">["data"],
  now: Date = new Date()
): EventOf<"ticket.triaged"> {
  return envelope(
    "ticket.triaged",
    `ticket.triaged:${ticketId}`,
    ticketId,
    data,
    now
  );
}

export function ticketAssigned(
  ticketId: string,
  data: EventOf<"ticket.assigned">["data"],
  now: Date = new Date()
): EventOf<"ticket.assigned"> {
  return envelope(
    "ticket.assigned",
    `ticket.assigned:${ticketId}:${String(data.assigneeId)}`,
    ticketId,
    data,
    now
  );
}

export function ticketResolved(
  ticketId: string,
  data: EventOf<"ticket.resolved">["data"],
  now: Date = new Date()
): EventOf<"ticket.resolved"> {
  return envelope(
    "ticket.resolved",
    `ticket.resolved:${ticketId}`,
    ticketId,
    data,
    now
  );
}

export function ticketSlaBreached(
  ticketId: string,
  data: EventOf<"ticket.sla_breached">["data"],
  now: Date = new Date()
): EventOf<"ticket.sla_breached"> {
  return envelope(
    "ticket.sla_breached",
    `ticket.sla_breached:${ticketId}`,
    ticketId,
    data,
    now
  );
}
