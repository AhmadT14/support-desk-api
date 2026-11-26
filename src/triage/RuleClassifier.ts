import type { TicketClassifier, TicketInput, Triage } from "./classifier.js";
import { findCategory } from "./categoryRules.js";
import { detectLanguage } from "./language.js";
import { normalize } from "./normalize.js";
import { findPriority } from "./priorityRules.js";
import { findSentiment } from "./sentiment.js";
import { maskPersonalData } from "./mask.js";

const MAX_SUMMARY_LENGTH = 280;

function summarize(ticket: TicketInput): string {
  const text = ticket.subject.trim() || ticket.body.trim() || "Empty ticket";
  return maskPersonalData(text).slice(0, MAX_SUMMARY_LENGTH);
}

export class RuleClassifier implements TicketClassifier {
  classify(ticket: TicketInput): Promise<Triage> {
    const rawText = `${ticket.subject}\n${ticket.body}`;
    const text = normalize(rawText);
    const category = findCategory(text);

    return Promise.resolve({
      category,
      priority: findPriority(text, category),
      language: detectLanguage(rawText),
      sentiment: findSentiment(text),
      summary: summarize(ticket),
      method: "rules"
    });
  }
}
