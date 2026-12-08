import type { AuthUser } from "../../auth/jwt.js";
import type { TicketEvent } from "../../bus/events.js";
import { AppDataSource } from "../config.js";

export interface StreamRow {
  id: string;
  type: string;
  payload: TicketEvent;
}

export async function insertEventLog(event: TicketEvent): Promise<void> {
  await AppDataSource.query(
    `INSERT INTO "event_log" ("eventId", "type", "ticketId", "payload", "occurredAt")
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT ("eventId") DO NOTHING`,
    [event.id, event.type, event.ticketId, event, event.occurredAt]
  );
}

export async function findMaxEventId(): Promise<number> {
  const rows = await AppDataSource.query<{ max: string | null }[]>(
    `SELECT max("id") AS "max" FROM "event_log"`
  );
  return Number(rows[0]?.max ?? 0);
}

export function findEventsForStream(
  user: AuthUser,
  after: number,
  upTo: number
): Promise<StreamRow[]> {
  return AppDataSource.query<StreamRow[]>(
    `SELECT "id", "type", "payload" FROM "event_log"
   WHERE "id" > $1 AND "id" <= $2
     AND ($3::int IS NULL
          OR "type" = 'ticket.created'
          OR "ticketId" IN (SELECT "id" FROM "tickets" WHERE "assigneeId" = $3)
          OR ("payload" #>> '{data,previousAssigneeId}')::int = $3)
   ORDER BY "id"`,
    [after, upTo, user.role === "admin" ? null : user.id]
  );
}
