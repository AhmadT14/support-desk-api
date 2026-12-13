import { setTimeout } from "node:timers/promises";
import { closeRabbitMq, connectRabbitMq, subscribe } from "../bus/eventBus.js";
import { AppDataSource } from "../db/config.js";
import { onShutdown } from "../shutdown.js";
import { RuleClassifier } from "../triage/RuleClassifier.js";
import { LlmClassifier } from "../triage/LlmClassifier.js";
import { GoogleGenAI } from "@google/genai";
import { saveAiCall } from "../db/repositories/aiCallRepository.js";
import { triageTicket } from "../services/triageService.js";
import { env } from "../config/envValidationSchema.js";

const failOnPurpose = process.env.TRIAGE_FAIL === "1";
const delayMs = Number(process.env.TRIAGE_DELAY_MS ?? 0);

await AppDataSource.initialize();
connectRabbitMq();

onShutdown("triage", async () => {
  await closeRabbitMq();
  await AppDataSource.destroy();
});
const rules = new RuleClassifier();
const classifier = env.LLM_API_KEY
  ? new LlmClassifier(
      new GoogleGenAI({ apiKey: env.LLM_API_KEY }),
      env.LLM_MODEL,
      rules,
      saveAiCall
    )
  : rules;

console.info(
  env.LLM_API_KEY
    ? `triage: using ${env.LLM_MODEL} with rules as the fallback`
    : "triage: no LLM_API_KEY, using rules only"
);

await subscribe("triage", async (event) => {
  if (failOnPurpose) throw new Error("TRIAGE_FAIL=1, failing on purpose");
  await setTimeout(delayMs);
  console.info(`triage: processing ticket ${event.ticketId}`);
  await triageTicket(classifier, event);
});

console.info("triage: worker started");
