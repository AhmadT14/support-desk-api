import type { EntityManager } from "typeorm";
import type { DeadLetterReason } from "../../domain/enums.js";
import { AppDataSource } from "../config.js";
import { DeadLetter } from "../entities/DeadLetter.js";

const deadLetterRepository = AppDataSource.getRepository(DeadLetter);

export interface DeadLetterInput {
  eventId: string;
  type: string;
  queue: string;
  reason: DeadLetterReason;
  payload: Record<string, unknown>;
}

export async function saveDeadLetter(input: DeadLetterInput): Promise<void> {
  await AppDataSource.query(
    `INSERT INTO dead_letters ("eventId", "type", "queue", "reason", "count", "payload")
     VALUES ($1, $2, $3, $4, 1, $5)
     ON CONFLICT ("eventId", "queue") DO UPDATE SET
       "type" = EXCLUDED."type",
       "reason" = EXCLUDED."reason",
       "payload" = EXCLUDED."payload",
       "createdAt" = EXCLUDED."createdAt",
       "count" = CASE WHEN dead_letters."replayedAt" IS NOT NULL
                      THEN dead_letters."count" + 1
                      ELSE dead_letters."count" END,
       "replayedAt" = NULL`,
    [
      input.eventId,
      input.type,
      input.queue,
      input.reason,
      JSON.stringify(input.payload)
    ]
  );
}

export function findDeadLetters(
  page: number,
  limit: number
): Promise<[DeadLetter[], number]> {
  return deadLetterRepository.findAndCount({
    order: { createdAt: "DESC", id: "DESC" },
    skip: (page - 1) * limit,
    take: limit
  });
}

export function findDeadLetterForUpdate(
  manager: EntityManager,
  id: number
): Promise<DeadLetter | null> {
  return manager.findOne(DeadLetter, {
    where: { id },
    lock: { mode: "pessimistic_write" }
  });
}

export function markReplayed(
  manager: EntityManager,
  deadLetter: DeadLetter
): Promise<DeadLetter> {
  deadLetter.replayedAt = new Date();
  return manager.save(deadLetter);
}
