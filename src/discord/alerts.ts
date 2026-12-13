import type { TicketEvent } from "../bus/events.js";
import type { Priority } from "../domain/enums.js";

export type WebhookMessage = {
  content?: string;
  embeds: {
    title: string;
    description?: string;
    url?: string;
    color: number;
    fields?: { name: string; value: string; inline?: boolean }[];
  }[];
  flags?: number;
  allowed_mentions: { users: string[] };
};

export const PRIORITY_COLORS: Record<Priority, number> = {
  low: 0x00ff00, // Green
  normal: 0xffff00, // Yellow
  high: 0xffa500, // Orange
  urgent: 0xff0000 // Red
};

export function buildAlert(
  event: TicketEvent,
  baseURL: string,
  assigneeDiscordId: string | null = null
): WebhookMessage | null {
  const url = `${baseURL}/tickets/${event.ticketId}`;
  switch (event.type) {
    case "ticket.triaged":
      if (event.data.priority !== "urgent") {
        return null;
      }
      return {
        embeds: [
          {
            title: `🚨 Urgent ticket: ${event.ticketId}`,
            ...(event.data.method === "llm"
              ? { description: escapeMarkdown(event.data.summary) }
              : {}),
            url,
            color: PRIORITY_COLORS.urgent,
            fields: [{ name: "Category", value: event.data.category }]
          }
        ],
        allowed_mentions: { users: [] }
      };

    case "ticket.sla_breached":
      return {
        embeds: [
          {
            title: `⏰ Deadline missed for ticket: ${event.ticketId}`,
            url,
            color: PRIORITY_COLORS[event.data.priority],
            fields: [
              {
                name: "Old agent",
                value: agentLabel(event.data.previousAssigneeId)
              },
              { name: "New agent", value: agentLabel(event.data.newAssigneeId) }
            ]
          }
        ],
        allowed_mentions: { users: [] }
      };
    case "ticket.assigned":
      if (event.data.priority !== "urgent") {
        return null;
      }
      return {
        content: assigneeDiscordId
          ? `<@${assigneeDiscordId}>`
          : agentLabel(event.data.assigneeId),
        embeds: [
          {
            title: `Urgent ticket assigned: ${event.ticketId}`,
            url,
            color: PRIORITY_COLORS[event.data.priority]
          }
        ],
        allowed_mentions: {
          users: assigneeDiscordId ? [assigneeDiscordId] : []
        }
      };
    default:
      return null;
  }
}

function agentLabel(agentId: number | null): string {
  if (agentId === null) {
    return "nobody";
  }
  return `Agent #${String(agentId)}`;
}

function escapeMarkdown(text: string): string {
  return text.replace(/[\\*_~`|><[\]()#-]/g, "\\$&");
}
