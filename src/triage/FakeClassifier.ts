import type { TicketClassifier, TicketInput, Triage } from "./classifier.js";

const DEFAULT_TRIAGE: Triage = {
  category: "billing",
  priority: "normal",
  language: "en",
  sentiment: "neutral",
  summary: "Fake summary",
  method: "llm"
};

export class FakeClassifier implements TicketClassifier {
  private readonly answer: Triage;
  readonly calls: TicketInput[] = [];

  constructor(overrides: Partial<Triage> = {}) {
    this.answer = { ...DEFAULT_TRIAGE, ...overrides };
  }

  classify(ticket: TicketInput): Promise<Triage> {
    this.calls.push(ticket);
    return Promise.resolve({ ...this.answer });
  }
}
