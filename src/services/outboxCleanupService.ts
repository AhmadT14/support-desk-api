import { deletePublishedBefore } from "../db/repositories/outboxRepository.js";

export const OUTBOX_KEEP_MS = 7 * 24 * 60 * 60 * 1000;
const DELETE_BATCH_SIZE = 1000;

export async function deleteOldPublishedOutbox(
  now: Date,
  keepMs = OUTBOX_KEEP_MS
): Promise<number> {
  const before = new Date(now.getTime() - keepMs);
  let total = 0;
  for (;;) {
    const deleted = await deletePublishedBefore(before, DELETE_BATCH_SIZE);
    total += deleted;
    if (deleted < DELETE_BATCH_SIZE) return total;
  }
}
