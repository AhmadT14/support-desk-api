import { GoogleGenAI } from "@google/genai";
import { AppDataSource } from "../src/db/config.js";
import { saveAiCall } from "../src/db/repositories/aiCallRepository.js";
import { LlmClassifier } from "../src/triage/LlmClassifier.js";
import { RuleClassifier } from "../src/triage/RuleClassifier.js";
import { env } from "../src/config/envValidationSchema.js";

const ticketId = process.argv[2];
if (!ticketId) {
  console.error("usage: try-llm.ts <ticketId>");
  process.exit(1);
}

await AppDataSource.initialize();

const client = new GoogleGenAI({ apiKey: process.env.LLM_API_KEY });
const classifier = new LlmClassifier(
  client,
  env.LLM_MODEL,
  new RuleClassifier(),
  saveAiCall
);

console.log(
  await classifier.classify({
    ticketId,
    subject: "Charged twice",
    body: "I paid for my subscription and was charged two times."
  })
);

await AppDataSource.destroy();
