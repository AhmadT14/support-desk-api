import { signToken } from "../../src/auth/jwt.js";
import { jwtConfig } from "../../src/auth/jwtConfig.js";
import { AppDataSource } from "../../src/db/config.js";
import { Ticket } from "../../src/db/entities/Ticket.js";
import { TicketMessage } from "../../src/db/entities/TicketMessage.js";
import { User } from "../../src/db/entities/User.js";
import type { Category, Language, Priority } from "../../src/domain/enums.js";
import { AgentSkill } from "../../src/db/entities/AgentSkill.js";
import { TriageResult } from "../../src/db/entities/TriageResult.js";
import { setTimeout as sleep } from "node:timers/promises";

export async function createCustomer(email: string): Promise<User> {
  return AppDataSource.getRepository(User).save({
    email,
    passwordHash: "not-used",
    role: "customer"
  });
}

export async function createAgent(email: string): Promise<User> {
  return AppDataSource.getRepository(User).save({
    email,
    passwordHash: "not-used",
    role: "agent",
    maxOpenTickets: 5
  });
}

export async function createAdmin(email: string): Promise<User> {
  return AppDataSource.getRepository(User).save({
    email,
    passwordHash: "not-used",
    role: "admin"
  });
}

export function bearer(user: User): string {
  return `Bearer ${signToken({ id: user.id, role: user.role }, jwtConfig)}`;
}

export async function createTicket(
  customer: User,
  assignee?: User
): Promise<Ticket> {
  return AppDataSource.getRepository(Ticket).save({
    customerId: customer.id,
    subject: `Ticket of ${customer.email ?? String(customer.id)}`,
    source: "api",
    status: assignee ? "assigned" : "new",
    assigneeId: assignee?.id ?? null
  });
}

export function countMessages(ticketId: string): Promise<number> {
  return AppDataSource.getRepository(TicketMessage).countBy({ ticketId });
}

export async function ticketStatus(ticketId: string): Promise<string> {
  const ticket = await AppDataSource.getRepository(Ticket).findOneByOrFail({
    id: ticketId
  });
  return ticket.status;
}

export async function createSkilledAgent(
  email: string,
  skills: { category: Category; language: Language }[],
  maxOpenTickets = 5
): Promise<User> {
  const agent = await AppDataSource.getRepository(User).save({
    email,
    passwordHash: "not-used",
    role: "agent",
    maxOpenTickets
  });
  await AppDataSource.getRepository(AgentSkill).save(
    skills.map((skill) => ({ agentId: agent.id, ...skill }))
  );
  return agent;
}

export async function createTriagedTicket(
  customer: User,
  options: {
    category?: Category;
    language?: Language;
    priority?: Priority;
    slaDueAt?: Date;
  } = {}
): Promise<Ticket> {
  const category = options.category ?? "billing";
  const language = options.language ?? "en";
  const priority = options.priority ?? "normal";

  const ticket = await AppDataSource.getRepository(Ticket).save({
    customerId: customer.id,
    subject: "Triaged ticket",
    source: "api",
    status: "triaged",
    assigneeId: null,
    category,
    priority,
    slaDueAt: options.slaDueAt ?? new Date(Date.now() + 60 * 60 * 1000)
  });

  await AppDataSource.getRepository(TriageResult).save({
    ticketId: ticket.id,
    method: "rules",
    category,
    priority,
    language,
    sentiment: "neutral",
    summary: "test",
    promptVersion: 1,
    latencyMs: 0
  });

  return ticket;
}

export async function fillAgent(
  agent: User,
  count: number,
  customer: User
): Promise<void> {
  for (let i = 0; i < count; i++) {
    await createTicket(customer, agent);
  }
}

export async function setCreatedAgo(
  ticketId: string,
  minutes: number
): Promise<void> {
  await AppDataSource.query(
    `UPDATE "tickets"
     SET "createdAt" = now() - make_interval(mins => $2),
         "updatedAt" = now() - make_interval(mins => $2)
     WHERE "id" = $1`,
    [ticketId, minutes]
  );
}

export async function waitForLockWaiters(count: number): Promise<void> {
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline) {
    const [row] = await AppDataSource.query<{ waiting: number }[]>(
      `SELECT count(*)::int AS waiting FROM pg_stat_activity
       WHERE datname = current_database() AND wait_event_type = 'Lock'`
    );
    if ((row?.waiting ?? 0) >= count) return;
    await sleep(20);
  }
  throw new Error(`fewer than ${String(count)} queries waited on a lock`);
}
