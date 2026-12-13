export const ROLES = ["customer", "agent", "admin"] as const;
export type Role = (typeof ROLES)[number];
export const ROLE = {
  CUSTOMER: "customer",
  AGENT: "agent",
  ADMIN: "admin"
} as const satisfies Record<string, Role>;

export const TICKET_STATUSES = [
  "new",
  "triaged",
  "assigned",
  "resolved",
  "closed"
] as const;
export type TicketStatus = (typeof TICKET_STATUSES)[number];

export const SOURCES = ["api", "discord"] as const;
export type Source = (typeof SOURCES)[number];

export const METHODS = ["llm", "rules"] as const;
export type Method = (typeof METHODS)[number];

export const OUTCOMES = ["ok", "invalid_output", "timeout", "error"] as const;
export type Outcome = (typeof OUTCOMES)[number];

export const LANGUAGES = ["ar", "en"] as const;
export type Language = (typeof LANGUAGES)[number];

export const CATEGORIES = [
  "billing",
  "bug",
  "account_access",
  "feature_request",
  "how_to",
  "other"
] as const;
export type Category = (typeof CATEGORIES)[number];

export const PRIORITIES = ["low", "normal", "high", "urgent"] as const;
export type Priority = (typeof PRIORITIES)[number];

export const SENTIMENTS = ["negative", "neutral", "positive"] as const;
export type Sentiment = (typeof SENTIMENTS)[number];

export const DEAD_LETTER_REASONS = ["rejected", "delivery_limit"] as const;
export type DeadLetterReason = (typeof DEAD_LETTER_REASONS)[number];

export const CONSUMERS = [
  "triage",
  "assignment",
  "notifier",
  "notifier_staff",
  "notifier_followup"
] as const;
export type Consumer = (typeof CONSUMERS)[number];

export const REQUESTABLE_TICKET_STATUSES = [
  "resolved",
  "closed"
] as const satisfies readonly TicketStatus[];
export type RequestableTicketStatus =
  (typeof REQUESTABLE_TICKET_STATUSES)[number];

export const TICKET_EVENT_TYPES = [
  "ticket.created",
  "ticket.triaged",
  "ticket.assigned",
  "ticket.resolved",
  "ticket.sla_breached"
] as const;
export type TicketEventTypes = (typeof TICKET_EVENT_TYPES)[number];
