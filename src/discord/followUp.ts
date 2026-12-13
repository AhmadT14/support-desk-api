import { InteractionResponseFlags } from "discord-interactions";
import type { Source } from "../domain/enums.js";
import type { WebhookMessage } from "./alerts.js";

export const FOLLOW_UP_MESSAGE = "An agent is on it.";
export const TOKEN_LIFETIME_MS = 15 * 60 * 1000;
const SAFETY_MARGIN_MS = 30 * 1000;

export function canFollowUp(
  ticket: { source: Source; discordToken: string | null; createdAt: Date },
  now: Date
): boolean {
  if (ticket.source !== "discord") return false;
  if (ticket.discordToken === null) return false;
  return (
    now.getTime() <
    ticket.createdAt.getTime() + TOKEN_LIFETIME_MS - SAFETY_MARGIN_MS
  );
}

export function followUpUrl(appId: string, token: string): string {
  return `https://discord.com/api/v10/webhooks/${appId}/${token}`;
}

export function followUpMessage(): WebhookMessage {
  return {
    content: FOLLOW_UP_MESSAGE,
    embeds: [],
    flags: InteractionResponseFlags.EPHEMERAL,
    allowed_mentions: { users: [] }
  };
}
