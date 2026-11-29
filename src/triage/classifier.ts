import z from "zod";
import {
  CATEGORIES,
  LANGUAGES,
  Method,
  PRIORITIES,
  SENTIMENTS
} from "../domain/enums.js";
import { SUMMARY_MAX_LENGTH } from "../domain/constants.js";

export const triageSchema = z.strictObject({
  category: z.enum(CATEGORIES),
  priority: z.enum(PRIORITIES),
  language: z.enum(LANGUAGES),
  sentiment: z.enum(SENTIMENTS),
  summary: z.string().trim().min(1).max(SUMMARY_MAX_LENGTH)
});

export type Triage = z.infer<typeof triageSchema> & { method: Method };

export interface TicketInput {
  ticketId: string;
  subject: string;
  body: string;
}

export interface TicketClassifier {
  classify(ticket: TicketInput): Promise<Triage>;
}
