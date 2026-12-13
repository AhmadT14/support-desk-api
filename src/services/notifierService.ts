import type { TicketEvent } from "../bus/events.js";
import type { Ticket } from "../db/entities/Ticket.js";
import { buildAlert, type WebhookMessage } from "../discord/alerts.js";
import {
  canFollowUp,
  followUpMessage,
  followUpUrl
} from "../discord/followUp.js";
import type { Clock } from "../domain/sla.js";
import { DiscordRejectedError } from "../errors/appErrors.js";

export type FollowUpTicket = Pick<
  Ticket,
  "source" | "discordToken" | "createdAt"
>;

export interface NotifierDeps {
  send: (url: string, message: WebhookMessage) => Promise<void>;
  findDiscordUserId: (userId: number) => Promise<string | null>;
  findFollowUpTicket: (ticketId: string) => Promise<FollowUpTicket | null>;
  clock: Clock;
  alertsWebhookUrl: string | undefined;
  publicBaseUrl: string;
  discordAppId: string;
}

export function createNotifier(deps: NotifierDeps) {
  async function sendStaffAlert(event: TicketEvent): Promise<void> {
    if (!deps.alertsWebhookUrl) return;

    const discordId =
      event.type === "ticket.assigned"
        ? await deps.findDiscordUserId(event.data.assigneeId)
        : null;

    const message = buildAlert(event, deps.publicBaseUrl, discordId);
    if (!message) return;

    await deps.send(deps.alertsWebhookUrl, message);
  }

  async function sendFollowUp(event: TicketEvent): Promise<void> {
    if (event.type !== "ticket.assigned") return;

    const ticket = await deps.findFollowUpTicket(event.ticketId);
    if (!ticket || ticket.source !== "discord") return;

    const now = deps.clock();
    const age = `${String(Math.round((now.getTime() - ticket.createdAt.getTime()) / 1000))} s`;
    const token = ticket.discordToken;

    if (token === null) {
      console.info(
        `notifier: follow-up skipped for ticket ${event.ticketId}: token already cleared (age ${age})`
      );
      return;
    }
    if (!canFollowUp(ticket, now)) {
      console.info(
        `notifier: follow-up skipped for ticket ${event.ticketId}: interaction token expired (age ${age})`
      );
      return;
    }

    try {
      await deps.send(followUpUrl(deps.discordAppId, token), followUpMessage());
    } catch (error) {
      if (
        error instanceof DiscordRejectedError &&
        (error.status === 401 || error.status === 404)
      ) {
        console.warn(
          `notifier: follow-up for ticket ${event.ticketId} rejected with ${String(error.status)} (age ${age}): token expired, or DISCORD_APP_ID is wrong`
        );
        return;
      }
      throw error;
    }
  }

  return { sendStaffAlert, sendFollowUp };
}
