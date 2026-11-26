import { And, LessThan, MoreThanOrEqual } from "typeorm";
import { AppDataSource } from "../config.js";
import { AiCall } from "../entities/AiCall.js";
import { TriageResult } from "../entities/TriageResult.js";

const aiCallRepository = AppDataSource.getRepository(AiCall);

export type AiCallInput = Pick<
  AiCall,
  | "ticketId"
  | "model"
  | "inputTokens"
  | "outputTokens"
  | "costMicroUsd"
  | "latencyMs"
  | "outcome"
>;

export interface AiUsageRow {
  calls: number;
  totalCostMicroUsd: number;
  triaged: number;
  fallbackRate: number | null;
}

export async function saveAiCall(call: AiCallInput): Promise<void> {
  await aiCallRepository.insert(call);
}

export async function findAiUsage(start: Date, end: Date): Promise<AiUsageRow> {
  const manager = AppDataSource.manager;
  const inRange = { createdAt: And(MoreThanOrEqual(start), LessThan(end)) };

  const [calls, totalCost, triage] = await Promise.all([
    manager.count(AiCall, { where: inRange }),
    manager.sum(AiCall, "costMicroUsd", inRange),
    manager
      .createQueryBuilder(TriageResult, "result")
      .select("count(*)::int", "triaged")
      .addSelect(
        `count(*) FILTER (WHERE result."method" = 'rules')::numeric / nullif(count(*), 0)`,
        "fallbackRate"
      )
      .where('result."createdAt" >= :start AND result."createdAt" < :end', {
        start,
        end
      })
      .getRawOne<{ triaged: number; fallbackRate: string | null }>()
  ]);

  const fallbackRate = triage?.fallbackRate ?? null;

  return {
    calls,
    totalCostMicroUsd: totalCost ?? 0,
    triaged: triage?.triaged ?? 0,
    fallbackRate: fallbackRate === null ? null : Number(fallbackRate)
  };
}
