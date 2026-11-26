import { AppDataSource } from "../config.js";
import { AiCall } from "../entities/AiCall.js";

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

export async function saveAiCall(call: AiCallInput): Promise<void> {
  await aiCallRepository.insert(call);
}
