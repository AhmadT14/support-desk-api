import { signToken } from "../../src/api/auth/jwt.js";
import { jwtConfig } from "../../src/api/auth/jwtConfig.js";
import { AppDataSource } from "../../src/db/config.js";
import { Ticket } from "../../src/db/entities/Ticket.js";
import { TicketMessage } from "../../src/db/entities/TicketMessage.js";
import { User } from "../../src/db/entities/User.js";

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
