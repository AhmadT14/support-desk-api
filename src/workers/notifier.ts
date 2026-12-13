import { closeRabbitMq, connectRabbitMq, subscribe } from "../bus/eventBus.js";
import type { TicketEvent } from "../bus/events.js";
import { env } from "../config/envValidationSchema.js";
import { AppDataSource } from "../db/config.js";
import { findFollowUpTicket } from "../db/repositories/ticketRepository.js";
import { findDiscordUserId } from "../db/repositories/userRepository.js";
import { buildAlert } from "../discord/alerts.js";
import {
  canFollowUp,
  followUpMessage,
  followUpUrl
} from "../discord/followUp.js";
import { sendWebhook } from "../discord/webhookClient.js";
import { DiscordRejectedError } from "../errors/appErrors.js";
import { sendOnce } from "../services/idempotencyService.js";
import { onShutdown } from "../shutdown.js";

await AppDataSource.initialize();
connectRabbitMq();

async function sendStaffAlert(event: TicketEvent): Promise<void> {
  const url = env.DISCORD_ALERTS_WEBHOOK_URL;
  if (!url) return;

  const discordId =
    event.type === "ticket.assigned"
      ? await findDiscordUserId(event.data.assigneeId)
      : null;

  const message = buildAlert(event, env.PUBLIC_BASE_URL, discordId);
  if (!message) return;

  await sendWebhook(url, message);
}

async function sendFollowUp(event: TicketEvent): Promise<void> {
  if (event.type !== "ticket.assigned") return;

  const ticket = await findFollowUpTicket(event.ticketId);
  if (!ticket) return;

  const token = ticket.discordToken;
  if (token === null || !canFollowUp(ticket, new Date())) {
    console.info(
      `notifier: follow-up skipped for ticket ${event.ticketId}: not a Discord ticket or token expired`
    );
    return;
  }

  try {
    await sendWebhook(
      followUpUrl(env.DISCORD_APP_ID, token),
      followUpMessage()
    );
  } catch (error) {
    if (
      error instanceof DiscordRejectedError &&
      (error.status === 401 || error.status === 404)
    ) {
      console.info(
        `notifier: follow-up skipped for ticket ${event.ticketId}: token expired`
      );
      return;
    }
    throw error;
  }
}
onShutdown("notifier", async () => {
  await closeRabbitMq();
  await AppDataSource.destroy();
});

await subscribe("notifier", async (event) => {
  console.info(`notifier: ${event.type} for ticket ${event.ticketId}`);

  const results = await Promise.allSettled([
    sendOnce("notifier_staff", event.id, () => sendStaffAlert(event)),
    sendOnce("notifier_followup", event.id, () => sendFollowUp(event))
  ]);

  for (const result of results) {
    if (result.status === "rejected") throw result.reason;
  }
});

console.info("notifier: worker started");
