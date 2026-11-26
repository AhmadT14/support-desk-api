import type { TicketClassifier, TicketInput, Triage } from "./classifier.js";
import { findCategory } from "./categoryRules.js";
import { detectLanguage } from "./language.js";
import { normalize } from "./normalize.js";
import { findPriority } from "./priorityRules.js";
import { findSentiment } from "./sentiment.js";
import { maskPersonalData } from "./mask.js";

const MAX_SUMMARY_LENGTH = 280;
const BODY_PREVIEW_LENGTH = 200;

function summarize(ticket: TicketInput): string {
  const subject = maskPersonalData(ticket.subject.trim());
  const body = maskPersonalData(ticket.body.trim())
    .slice(0, BODY_PREVIEW_LENGTH)
    .trim();
  const text = [subject, body].filter((part) => part.length > 0).join(" — ");
  return (text || "Empty ticket").slice(0, MAX_SUMMARY_LENGTH);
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
