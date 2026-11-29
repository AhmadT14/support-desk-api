import { GoogleGenAI } from "@google/genai";
import { LlmClassifier } from "../triage/LlmClassifier.js";
import { RuleClassifier } from "../triage/RuleClassifier.js";
import { env } from "../config/envValidationSchema.js";
import { randomUUID } from "crypto";

if (!env.LLM_API_KEY) {
  console.error("LLM_API_KEY is not set in .env");
  process.exit(1);
}

const client = new GoogleGenAI({ apiKey: env.LLM_API_KEY });
const classifier = new LlmClassifier(
  client,
  env.LLM_MODEL,
  new RuleClassifier(),
  (call) => {
    console.info(
      "ai call:",
      call.outcome,
      `${String(call.inputTokens)}+${String(call.outputTokens)} tokens`,
      `${String(call.costMicroUsd)} µUSD`
    );
    return Promise.resolve();
  }
);
const result = await classifier.classify({
  ticketId: randomUUID(),
  subject: "Charged twice",
  body: "I paid for my subscription and was charged two times."
});
if (result.method === "rules") {
  console.error(
    "The LLM call failed and the rules answered instead. See the warning above for why."
  );
  process.exit(1);
}
console.log(result);
