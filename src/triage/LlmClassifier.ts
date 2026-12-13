import type { GoogleGenAI } from "@google/genai";
import { z } from "zod";
import type { AiCallInput } from "../db/repositories/aiCallRepository.js";
import type { Outcome } from "../domain/enums.js";
import {
  triageSchema,
  type TicketClassifier,
  type TicketInput,
  type Triage
} from "./classifier.js";
import { buildUserMessage, SYSTEM_PROMPT } from "./prompt.js";
import { maskPersonalData } from "./mask.js";

const TIMEOUT_MS = 10_000;
const MAX_OUTPUT_TOKENS = 2048;
const USD_PER_MILLION_TOKENS: Record<
  string,
  { input: number; output: number }
> = {
  "gemini-3.5-flash-lite": { input: 0.3, output: 2.5 },
  "gemini-3.5-flash": { input: 1.5, output: 9 }
};
const BREAKER_FAILURES = 5;
const BREAKER_OPEN_MS = 60_000;

function isTimeout(error: unknown): boolean {
  return error instanceof Error && error.name === "APIConnectionTimeoutError";
}

type ParsedOutput =
  | { ok: true; answer: z.infer<typeof triageSchema> }
  | { ok: false; error: string };

function parseOutput(text: string | undefined): ParsedOutput {
  let json: unknown;
  try {
    json = JSON.parse(text ?? "");
  } catch {
    return { ok: false, error: "The output is not valid JSON." };
  }

  const result = triageSchema.safeParse(json);
  return result.success
    ? { ok: true, answer: result.data }
    : { ok: false, error: z.prettifyError(result.error) };
}

export class LlmClassifier implements TicketClassifier {
  private failuresInARow = 0;
  private skipLlmUntil = 0;
  private readonly price: { input: number; output: number };
  constructor(
    private readonly client: GoogleGenAI,
    private readonly model: string,
    private readonly fallback: TicketClassifier,
    private readonly recordCall: (call: AiCallInput) => Promise<void>
  ) {
    const price = USD_PER_MILLION_TOKENS[model];
    if (!price) {
      throw new Error(
        `No price for model "${model}"; add it to USD_PER_MILLION_TOKENS`
      );
    }
    this.price = price;
  }
  async classify(ticket: TicketInput): Promise<Triage> {
    if (Date.now() < this.skipLlmUntil) {
      return this.fallback.classify(ticket);
    }
    try {
      return await this.classifyWithLlm(ticket);
    } catch (error) {
      console.warn(
        "LLM triage failed, using the fallback:",
        error instanceof Error ? error.message : String(error)
      );
      return this.fallback.classify(ticket);
    }
  }
  private async classifyWithLlm(ticket: TicketInput): Promise<Triage> {
    const masked = {
      ticketId: ticket.ticketId,
      subject: maskPersonalData(ticket.subject),
      body: maskPersonalData(ticket.body)
    };

    const first = await this.ask(ticket.ticketId, buildUserMessage(masked));
    if (first.ok) {
      return { ...first.answer, method: "llm" };
    }

    const retryMessage = `${buildUserMessage(masked)}

Your previous output was invalid:
${first.error}
Return a corrected output.`;

    const second = await this.ask(ticket.ticketId, retryMessage);
    if (second.ok) {
      return { ...second.answer, method: "llm" };
    }

    throw new Error(`LLM output is still invalid: ${second.error}`);
  }

  private async ask(ticketId: string, input: string): Promise<ParsedOutput> {
    const startedAt = performance.now();
    let interaction;
    try {
      interaction = await this.client.interactions.create(
        {
          model: this.model,
          system_instruction: SYSTEM_PROMPT,
          input,
          store: false,
          response_format: {
            type: "text",
            mime_type: "application/json",
            schema: z.toJSONSchema(triageSchema)
          },
          generation_config: {
            thinking_level: "low",
            max_output_tokens: MAX_OUTPUT_TOKENS
          }
        },
        { timeout: TIMEOUT_MS, maxRetries: 2 }
      );
    } catch (error) {
      this.noteFailure();
      await this.record(
        ticketId,
        startedAt,
        isTimeout(error) ? "timeout" : "error",
        { input: 0, output: 0 }
      );
      throw error;
    }

    this.failuresInARow = 0;
    const usage = interaction.usage;
    const tokens = {
      input: usage?.total_input_tokens ?? 0,
      output:
        (usage?.total_output_tokens ?? 0) + (usage?.total_thought_tokens ?? 0)
    };

    if (interaction.status !== "completed") {
      await this.record(ticketId, startedAt, "error", tokens);
      throw new Error(
        `LLM interaction ended with status "${interaction.status}"`
      );
    }

    const parsed = parseOutput(interaction.output_text);
    await this.record(
      ticketId,
      startedAt,
      parsed.ok ? "ok" : "invalid_output",
      tokens
    );
    return parsed;
  }
  private async record(
    ticketId: string,
    startedAt: number,
    outcome: Outcome,
    tokens: { input: number; output: number }
  ): Promise<void> {
    try {
      await this.recordCall({
        ticketId,
        model: this.model,
        inputTokens: tokens.input,
        outputTokens: tokens.output,
        costMicroUsd: Math.round(
          tokens.input * this.price.input + tokens.output * this.price.output
        ),
        latencyMs: Math.round(performance.now() - startedAt),
        outcome
      });
    } catch (error) {
      console.warn(
        "Could not record the AI call:",
        error instanceof Error ? error.message : String(error)
      );
    }
  }
  private noteFailure(): void {
    this.failuresInARow += 1;
    if (this.failuresInARow >= BREAKER_FAILURES) {
      this.skipLlmUntil = Date.now() + BREAKER_OPEN_MS;
      console.warn(
        `LLM failed ${String(this.failuresInARow)} times in a row, using rules for ${String(BREAKER_OPEN_MS / 1000)} s`
      );
    }
  }
}
