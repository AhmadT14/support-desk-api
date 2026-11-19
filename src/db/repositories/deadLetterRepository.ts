import type { EntityManager, QueryDeepPartialEntity } from "typeorm";
import type { DeadLetterReason } from "../../domain/enums.js";
import { AppDataSource } from "../config.js";
import { DeadLetter } from "../entities/DeadLetter.js";

const deadLetterRepository = AppDataSource.getRepository(DeadLetter);

export interface DeadLetterInput {
  eventId: string;
  type: string;
  queue: string;
  reason: DeadLetterReason;
  count: number;
  payload: Record<string, unknown>;
}

export async function saveDeadLetter(input: DeadLetterInput): Promise<void> {
  await deadLetterRepository
    .createQueryBuilder()
    .insert()
    .into(DeadLetter)
    .values(input as QueryDeepPartialEntity<DeadLetter>)
    .orUpdate(
      ["type", "reason", "count", "payload", "createdAt", "replayedAt"],
      ["eventId", "queue"]
    )
    .execute();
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
