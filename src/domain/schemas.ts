import z from "zod";
import {
  CATEGORIES,
  DEAD_LETTER_REASONS,
  LANGUAGES,
  METHODS,
  PRIORITIES,
  REQUESTABLE_TICKET_STATUSES,
  SENTIMENTS,
  SOURCES,
  TICKET_STATUSES
} from "./enums.js";
import { AI_USAGE_DEFAULT_DAYS, DAY_MS } from "./constants.js";

export const logInSchema = z.object({
  email: z.email().trim().toLowerCase(),
  password: z.string().min(1).max(200)
});
export type LogInBody = z.infer<typeof logInSchema>;

export const createTicketSchema = z.object({
  subject: z.string().trim().min(1).max(200),
  body: z.string().min(1).max(5000)
});
export type CreateTicketBody = z.infer<typeof createTicketSchema>;

export const ticketIdParametersSchema = z.object({
  id: z.uuid()
});
export type TicketIdParameters = z.infer<typeof ticketIdParametersSchema>;

export const ticketMessageResponseSchema = z.object({
  id: z.number().int(),
  authorId: z.number().int(),
  body: z.string(),
  createdAt: z.date()
});
export type TicketMessageResponse = z.infer<typeof ticketMessageResponseSchema>;

export const triageResultResponseSchema = z.object({
  method: z.enum(METHODS),
  category: z.enum(CATEGORIES),
  priority: z.enum(PRIORITIES),
  language: z.enum(LANGUAGES),
  sentiment: z.enum(SENTIMENTS),
  summary: z.string(),
  createdAt: z.date()
});

export const ticketResponseSchema = z.object({
  id: z.uuid(),
  customerId: z.number().int(),
  assigneeId: z.number().int().nullable(),
  subject: z.string(),
  status: z.enum(TICKET_STATUSES),
  priority: z.enum(PRIORITIES).nullable(),
  category: z.enum(CATEGORIES).nullable(),
  source: z.enum(SOURCES),
  createdAt: z.date(),
  updatedAt: z.date(),
  slaDueAt: z.date().nullable(),
  firstAgentReplyAt: z.date().nullable(),
  slaBreachedAt: z.date().nullable()
});
export type TicketResponse = z.infer<typeof ticketResponseSchema>;

export const ticketDetailsResponseSchema = ticketResponseSchema.extend({
  messages: z.array(ticketMessageResponseSchema),
  triage: triageResultResponseSchema.nullable()
});
export type TicketDetailsResponse = z.infer<typeof ticketDetailsResponseSchema>;

export const ticketQuerySchema = z.object({
  status: z.enum(TICKET_STATUSES).optional(),
  priority: z.enum(PRIORITIES).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20)
});
export type TicketQuery = z.infer<typeof ticketQuerySchema>;

export const ticketListResponseSchema = z.object({
  items: z.array(ticketResponseSchema),
  page: z.number().int(),
  limit: z.number().int(),
  total: z.number().int()
});
export type TicketListResponse = z.infer<typeof ticketListResponseSchema>;

export const createTicketMessageSchema = z.object({
  body: z.string().min(1).max(5000)
});
export type CreateTicketMessageBody = z.infer<typeof createTicketMessageSchema>;

export const changeTicketStatusSchema = z.object({
  status: z.enum(REQUESTABLE_TICKET_STATUSES)
});

export type ChangeTicketStatusBody = z.infer<typeof changeTicketStatusSchema>;

export const deadLetterQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20)
});
export type DeadLetterQuery = z.infer<typeof deadLetterQuerySchema>;

export const deadLetterIdParametersSchema = z.object({
  id: z.coerce.number().int().min(1)
});
export type DeadLetterIdParameters = z.infer<
  typeof deadLetterIdParametersSchema
>;

export const deadLetterResponseSchema = z.object({
  id: z.number().int(),
  eventId: z.string(),
  type: z.string(),
  queue: z.string(),
  reason: z.enum(DEAD_LETTER_REASONS),
  count: z.number().int(),
  payload: z.record(z.string(), z.unknown()),
  createdAt: z.date(),
  replayedAt: z.date().nullable()
});
export type DeadLetterResponse = z.infer<typeof deadLetterResponseSchema>;

export const deadLetterListResponseSchema = z.object({
  items: z.array(deadLetterResponseSchema),
  page: z.number().int(),
  limit: z.number().int(),
  total: z.number().int()
});
export type DeadLetterListResponse = z.infer<
  typeof deadLetterListResponseSchema
>;

function toDateString(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export const aiUsageQuerySchema = z
  .object({
    from: z.iso.date().optional(),
    to: z.iso.date().optional()
  })
  .transform(({ from, to }) => {
    const end = to ?? toDateString(new Date());
    const start =
      from ??
      toDateString(
        new Date(Date.parse(end) - (AI_USAGE_DEFAULT_DAYS - 1) * DAY_MS)
      );
    return { from: start, to: end };
  })
  .refine(({ from, to }) => from <= to, {
    message: "from must be on or before to",
    path: ["from"]
  });
export type AiUsageQuery = z.infer<typeof aiUsageQuerySchema>;
