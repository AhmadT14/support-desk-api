import { findAiUsage } from "../db/repositories/aiCallRepository.js";
import { DAY_MS } from "../domain/constants.js";
import type { AiUsageQuery } from "../domain/schemas.js";

export async function getAiUsage(query: AiUsageQuery) {
  const start = startOfDayUtc(query.from);
  const end = new Date(startOfDayUtc(query.to).getTime() + DAY_MS);

  const usage = await findAiUsage(start, end);
  return { from: query.from, to: query.to, ...usage };
}

function startOfDayUtc(date: string): Date {
  return new Date(`${date}T00:00:00.000Z`);
}
