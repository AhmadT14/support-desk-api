import type { GoogleGenAI } from "@google/genai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AiCallInput } from "../../../src/db/repositories/aiCallRepository.js";
import { FakeClassifier } from "../../../src/triage/FakeClassifier.js";
import { LlmClassifier } from "../../../src/triage/LlmClassifier.js";

const MODEL = "gemini-3.5-flash-lite";

const TICKET = {
  ticketId: "11111111-1111-1111-1111-111111111111",
  subject: "Charged twice",
  body: "I was charged twice this month, please refund one."
};

const VALID_ANSWER = {
  category: "billing",
  priority: "urgent",
  language: "en",
  sentiment: "negative",
  summary: "The customer was charged twice and wants a refund."
};

const USAGE = {
  total_input_tokens: 1000,
  total_output_tokens: 200,
  total_thought_tokens: 50
};

function reply(outputText: string) {
  return { status: "completed", output_text: outputText, usage: USAGE };
}

function replyWith(answer: unknown) {
  return reply(JSON.stringify(answer));
}

function namedError(name: string, message: string): Error {
  return Object.assign(new Error(message), { name });
}

let create: ReturnType<typeof vi.fn>;
let recordCall: ReturnType<typeof vi.fn<(call: AiCallInput) => Promise<void>>>;
let fallback: FakeClassifier;
let classifier: LlmClassifier;

function sentInputs(): string[] {
  return create.mock.calls.map(
    ([params]) => (params as { input: string }).input
  );
}

function recordedOutcomes(): string[] {
  return recordCall.mock.calls.map(([call]) => call.outcome);
}

beforeEach(() => {
  create = vi.fn();
  recordCall = vi.fn(() => Promise.resolve());
  fallback = new FakeClassifier({ method: "rules", priority: "low" });
  const client = { interactions: { create } } as unknown as GoogleGenAI;
  classifier = new LlmClassifier(client, MODEL, fallback, recordCall);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("LlmClassifier: valid output", () => {
  it("returns the LLM answer with method llm and does not use the fallback", async () => {
    create.mockResolvedValueOnce(replyWith(VALID_ANSWER));

    const triage = await classifier.classify(TICKET);

    expect(triage).toEqual({ ...VALID_ANSWER, method: "llm" });
    expect(create).toHaveBeenCalledTimes(1);
    expect(fallback.calls).toHaveLength(0);
    expect(recordedOutcomes()).toEqual(["ok"]);
  });

  it("sends the call with a 10 second timeout and no SDK retries", async () => {
    create.mockResolvedValueOnce(replyWith(VALID_ANSWER));

    await classifier.classify(TICKET);

    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({ model: MODEL, store: false }),
      { timeout: 10_000, maxRetries: 2 }
    );
  });

  it("records the model, tokens and cost of the call", async () => {
    create.mockResolvedValueOnce(replyWith(VALID_ANSWER));

    await classifier.classify(TICKET);

    expect(recordCall).toHaveBeenCalledWith(
      expect.objectContaining({
        ticketId: TICKET.ticketId,
        model: MODEL,
        inputTokens: 1000,
        outputTokens: 250,
        costMicroUsd: 925,
        outcome: "ok"
      })
    );
  });

  it("uses the price of the configured model", async () => {
    const client = { interactions: { create } } as unknown as GoogleGenAI;
    classifier = new LlmClassifier(
      client,
      "gemini-3.5-flash",
      fallback,
      recordCall
    );
    create.mockResolvedValueOnce(replyWith(VALID_ANSWER));

    await classifier.classify(TICKET);

    expect(recordCall).toHaveBeenCalledWith(
      expect.objectContaining({
        model: "gemini-3.5-flash",
        costMicroUsd: 3750
      })
    );
  });

  it("refuses to start with a model that has no price", () => {
    const client = { interactions: { create } } as unknown as GoogleGenAI;

    expect(
      () => new LlmClassifier(client, "unknown-model", fallback, recordCall)
    ).toThrow(/No price for model "unknown-model"/);
  });

  it("still returns the answer when recording the call fails", async () => {
    create.mockResolvedValueOnce(replyWith(VALID_ANSWER));
    recordCall.mockRejectedValueOnce(new Error("database is down"));

    await expect(classifier.classify(TICKET)).resolves.toMatchObject({
      method: "llm"
    });
  });
});

describe("LlmClassifier: masking", () => {
  it("never sends emails, phone numbers or card numbers to the LLM", async () => {
    create.mockResolvedValueOnce(replyWith(VALID_ANSWER));

    await classifier.classify({
      ticketId: TICKET.ticketId,
      subject: "Refund to ahmad@test.com",
      body: "Call me on 0591234567, my card is 4111 1111 1111 1111."
    });

    const [input = ""] = sentInputs();
    expect(input).not.toContain("ahmad@test.com");
    expect(input).not.toContain("0591234567");
    expect(input).not.toContain("4111 1111 1111 1111");
    expect(input).toContain("[EMAIL]");
    expect(input).toContain("[PHONE]");
    expect(input).toContain("[CARD]");
  });
});

describe("LlmClassifier: invalid output retry", () => {
  it("retries once with the error when the output is not JSON", async () => {
    create
      .mockResolvedValueOnce(reply("Sure! The category is billing."))
      .mockResolvedValueOnce(replyWith(VALID_ANSWER));

    const triage = await classifier.classify(TICKET);

    expect(triage.method).toBe("llm");
    expect(create).toHaveBeenCalledTimes(2);
    const [, retry = ""] = sentInputs();
    expect(retry).toContain("Your previous output was invalid");
    expect(retry).toContain("not valid JSON");
    expect(recordedOutcomes()).toEqual(["invalid_output", "ok"]);
  });

  it("retries once with the Zod error when a value is outside the schema", async () => {
    create
      .mockResolvedValueOnce(
        replyWith({ ...VALID_ANSWER, priority: "critical" })
      )
      .mockResolvedValueOnce(replyWith(VALID_ANSWER));

    const triage = await classifier.classify(TICKET);

    expect(triage).toEqual({ ...VALID_ANSWER, method: "llm" });
    const [, retry = ""] = sentInputs();
    expect(retry).toContain("priority");
  });

  it.each([
    ["an extra field", { ...VALID_ANSWER, assignTo: "admin" }],
    ["an empty summary", { ...VALID_ANSWER, summary: "  " }],
    ["a missing field", { ...VALID_ANSWER, category: undefined }],
    [
      "a summary over 280 characters",
      { ...VALID_ANSWER, summary: "a".repeat(281) }
    ]
  ])("treats an answer with %s as invalid", async (_name, answer) => {
    create
      .mockResolvedValueOnce(replyWith(answer))
      .mockResolvedValueOnce(replyWith(VALID_ANSWER));

    await classifier.classify(TICKET);

    expect(recordedOutcomes()).toEqual(["invalid_output", "ok"]);
  });

  it("falls back to rules when the retry is still invalid, and never asks a third time", async () => {
    create
      .mockResolvedValueOnce(reply("not json"))
      .mockResolvedValueOnce(
        replyWith({ ...VALID_ANSWER, category: "refund" })
      );

    const triage = await classifier.classify(TICKET);

    expect(triage.method).toBe("rules");
    expect(create).toHaveBeenCalledTimes(2);
    expect(fallback.calls).toEqual([TICKET]);
    expect(recordedOutcomes()).toEqual(["invalid_output", "invalid_output"]);
  });

  it("falls back to rules when the output is empty", async () => {
    create.mockResolvedValue({
      status: "completed",
      output_text: undefined,
      usage: undefined
    });

    const triage = await classifier.classify(TICKET);

    expect(triage.method).toBe("rules");
    expect(recordedOutcomes()).toEqual(["invalid_output", "invalid_output"]);
    expect(recordCall).toHaveBeenCalledWith(
      expect.objectContaining({
        inputTokens: 0,
        outputTokens: 0,
        costMicroUsd: 0
      })
    );
  });
});

describe("LlmClassifier: timeout and API errors", () => {
  it("falls back to rules on a timeout and records it as a timeout", async () => {
    create.mockRejectedValueOnce(
      namedError("APIConnectionTimeoutError", "Request timed out.")
    );

    const triage = await classifier.classify(TICKET);

    expect(triage.method).toBe("rules");
    expect(fallback.calls).toEqual([TICKET]);
    expect(create).toHaveBeenCalledTimes(1);
    expect(recordedOutcomes()).toEqual(["timeout"]);
    expect(recordCall).toHaveBeenCalledWith(
      expect.objectContaining({
        inputTokens: 0,
        outputTokens: 0,
        costMicroUsd: 0
      })
    );
  });

  it("falls back to rules on an API error and records it as an error", async () => {
    create.mockRejectedValueOnce(namedError("InternalServerError", "500"));

    const triage = await classifier.classify(TICKET);

    expect(triage.method).toBe("rules");
    expect(recordedOutcomes()).toEqual(["error"]);
  });

  it("falls back to rules when the retry call fails", async () => {
    create
      .mockResolvedValueOnce(reply("not json"))
      .mockRejectedValueOnce(namedError("RateLimitError", "429"));

    const triage = await classifier.classify(TICKET);

    expect(triage.method).toBe("rules");
    expect(recordedOutcomes()).toEqual(["invalid_output", "error"]);
  });
  it("goes straight to rules when the interaction is not completed", async () => {
    create.mockResolvedValueOnce({
      ...reply('{"category":"bill'),
      status: "incomplete"
    });

    const triage = await classifier.classify(TICKET);

    expect(triage.method).toBe("rules");
    expect(create).toHaveBeenCalledTimes(1);
    expect(recordedOutcomes()).toEqual(["error"]);
  });
});

describe("LlmClassifier: circuit breaker", () => {
  async function failTimes(count: number): Promise<void> {
    for (let i = 0; i < count; i += 1) {
      await classifier.classify(TICKET);
    }
  }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-26T10:00:00Z"));
  });

  it("skips the LLM after 5 failures in a row", async () => {
    create.mockRejectedValue(namedError("InternalServerError", "500"));

    await failTimes(5);
    const triage = await classifier.classify(TICKET);

    expect(create).toHaveBeenCalledTimes(5);
    expect(triage.method).toBe("rules");
  });

  it("tries the LLM again after 60 seconds", async () => {
    create.mockRejectedValue(namedError("InternalServerError", "500"));
    await failTimes(5);

    vi.advanceTimersByTime(59_000);
    await classifier.classify(TICKET);
    expect(create).toHaveBeenCalledTimes(5);

    vi.advanceTimersByTime(1_000);
    create.mockResolvedValueOnce(replyWith(VALID_ANSWER));
    const triage = await classifier.classify(TICKET);

    expect(create).toHaveBeenCalledTimes(6);
    expect(triage.method).toBe("llm");
  });

  it("starts counting again after a successful call", async () => {
    create
      .mockRejectedValueOnce(namedError("InternalServerError", "500"))
      .mockRejectedValueOnce(namedError("InternalServerError", "500"))
      .mockRejectedValueOnce(namedError("InternalServerError", "500"))
      .mockRejectedValueOnce(namedError("InternalServerError", "500"))
      .mockResolvedValueOnce(replyWith(VALID_ANSWER))
      .mockRejectedValue(namedError("InternalServerError", "500"));

    await failTimes(9);

    expect(create).toHaveBeenCalledTimes(9);
  });
});
