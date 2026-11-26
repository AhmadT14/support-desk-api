import {
  IsNull,
  LessThan,
  type EntityManager,
  type FindOptionsWhere
} from "typeorm";
import type { Priority, Source, TicketStatus } from "../../domain/enums.js";
import { AppDataSource } from "../config.js";
import { Ticket } from "../entities/Ticket.js";
import { TicketMessage } from "../entities/TicketMessage.js";
import { TriageResult } from "../entities/TriageResult.js";
import { Triage } from "../../triage/classifier.js";
import { PROMPT_VERSION } from "../../triage/prompt.js";
import { slaDueAt } from "../../domain/sla.js";

const ticketRepository = AppDataSource.getRepository(Ticket);
const ticketMessageRepository = AppDataSource.getRepository(TicketMessage);
const triageResultRepository = AppDataSource.getRepository(TriageResult);
const REPUBLISH_AFTER_MS = 5 * 60 * 1000;
const UNPUBLISHED_TICKETS_LIMIT = 100;

export function insertTicket(
  manager: EntityManager,
  input: { customerId: number; subject: string; source: Source }
): Promise<Ticket> {
  return manager.save(manager.create(Ticket, input));
}

export async function insertDiscordTicket(
  manager: EntityManager,
  input: {
    customerId: number;
    subject: string;
    sourceRef: string;
    discordToken: string;
  }
): Promise<Ticket | null> {
  const rows = await manager.query<{ id: string }[]>(
    `INSERT INTO "tickets" ("customerId", "subject", "source", "sourceRef", "discordToken")
     VALUES ($1, $2, 'discord', $3, $4)
     ON CONFLICT ("sourceRef") DO NOTHING
     RETURNING "id"`,
    [input.customerId, input.subject, input.sourceRef, input.discordToken]
  );

  const [row] = rows;

  return row ? manager.findOneByOrFail(Ticket, { id: row.id }) : null;
}

export function findTicketBySourceRef(
  manager: EntityManager,
  sourceRef: string
): Promise<Ticket> {
  return manager.findOneByOrFail(Ticket, { sourceRef });
}

export function insertTicketMessage(
  manager: EntityManager,
  input: { ticketId: string; authorId: number; body: string }
): Promise<TicketMessage> {
  return manager.save(manager.create(TicketMessage, input));
}

export interface TicketWithDetails {
  ticket: Ticket;
  messages: TicketMessage[];
  triage: TriageResult | null;
}

export interface TicketScope {
  customerId?: number;
  assigneeId?: number;
}

function scopeToWhere(scope: TicketScope): FindOptionsWhere<Ticket> {
  const where: FindOptionsWhere<Ticket> = {};

  if (scope.customerId !== undefined) where.customerId = scope.customerId;
  if (scope.assigneeId !== undefined) where.assigneeId = scope.assigneeId;

  return where;
}

export async function findTicketById(
  id: string,
  scope: TicketScope = {}
): Promise<TicketWithDetails | null> {
  const ticket = await ticketRepository.findOneBy({
    ...scopeToWhere(scope),
    id
  });

  if (!ticket) {
    return null;
  }

  const [messages, triage] = await Promise.all([
    ticketMessageRepository.find({
      where: { ticketId: id },
      order: { createdAt: "ASC", id: "ASC" }
    }),
    triageResultRepository.findOneBy({ ticketId: id })
  ]);

  return { ticket, messages, triage };
}

export function findTicketForUpdate(
  manager: EntityManager,
  id: string,
  scope: TicketScope = {}
): Promise<Ticket | null> {
  return manager.findOne(Ticket, {
    where: { ...scopeToWhere(scope), id },
    lock: { mode: "pessimistic_write" }
  });
}

export interface TicketFilter extends TicketScope {
  status?: TicketStatus;
  priority?: Priority;
  page: number;
  limit: number;
}

export function findTickets(filter: TicketFilter): Promise<[Ticket[], number]> {
  const where = scopeToWhere(filter);

  if (filter.status) where.status = filter.status;
  if (filter.priority) where.priority = filter.priority;

  return ticketRepository.findAndCount({
    where,
    order: { createdAt: "DESC", id: "DESC" },
    skip: (filter.page - 1) * filter.limit,
    take: filter.limit
  });
}

export async function markFirstAgentReply(
  manager: EntityManager,
  ticketId: string
): Promise<void> {
  await manager.update(
    Ticket,
    { id: ticketId, firstAgentReplyAt: IsNull() },
    { firstAgentReplyAt: () => "now()" }
  );
}

export async function markCreatedEventPublished(
  ticketId: string
): Promise<void> {
  await ticketRepository.update(
    { id: ticketId, createdEventPublishedAt: IsNull() },
    { createdEventPublishedAt: () => "now()" }
  );
}

export function saveTicketStatus(
  manager: EntityManager,
  ticket: Ticket,
  status: TicketStatus
): Promise<Ticket> {
  ticket.status = status;
  return manager.save(ticket);
}

export function findNewUnPublishedTickets(): Promise<Ticket[]> {
  return ticketRepository.find({
    where: {
      status: "new",
      createdEventPublishedAt: IsNull(),
      createdAt: LessThan(new Date(Date.now() - REPUBLISH_AFTER_MS))
    },
    order: { createdAt: "ASC" },
    take: UNPUBLISHED_TICKETS_LIMIT
  });
}

export async function findTicketForTriage(
  ticketId: string
): Promise<{ ticket: Ticket; body: string } | null> {
  const ticket = await ticketRepository.findOneBy({ id: ticketId });
  if (!ticket) return null;

  const first = await ticketMessageRepository.findOne({
    where: { ticketId },
    order: { createdAt: "ASC", id: "ASC" }
  });
  return { ticket, body: first?.body ?? "" };
}

export async function saveTriage(
  manager: EntityManager,
  ticket: Ticket,
  triage: Triage,
  latencyMs: number
): Promise<void> {
  await manager
    .createQueryBuilder()
    .insert()
    .into(TriageResult)
    .values({
      ticketId: ticket.id,
      method: triage.method,
      category: triage.category,
      priority: triage.priority,
      language: triage.language,
      sentiment: triage.sentiment,
      summary: triage.summary,
      promptVersion: PROMPT_VERSION,
      latencyMs
    })
    .orIgnore()
    .execute();

  await manager.update(
    Ticket,
    { id: ticket.id, status: "new" },
    {
      category: triage.category,
      priority: triage.priority,
      slaDueAt: slaDueAt(ticket.createdAt, triage.priority),
      status: "triaged"
    }
  );
}

export function findTriageResult(
  ticketId: string
): Promise<TriageResult | null> {
  return triageResultRepository.findOneBy({ ticketId });
}
