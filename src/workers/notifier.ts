import { closeRabbitMq, connectRabbitMq, subscribe } from "../bus/eventBus.js";
import { AppDataSource } from "../db/config.js";
import { sendOnce } from "../services/idempotencyService.js";
import { onShutdown } from "../shutdown.js";
import { env } from "../config/envValidationSchema.js";
import { findFollowUpTicket } from "../db/repositories/ticketRepository.js";
import { findDiscordUserId } from "../db/repositories/userRepository.js";
import { sendWebhook } from "../discord/webhookClient.js";
import { systemClock } from "../domain/sla.js";
import { createNotifier } from "../services/notifierService.js";

await AppDataSource.initialize();
connectRabbitMq();

const { sendStaffAlert, sendFollowUp } = createNotifier({
  send: (url, message) => sendWebhook(url, message),
  findDiscordUserId,
  findFollowUpTicket,
  clock: systemClock,
  alertsWebhookUrl: env.DISCORD_ALERTS_WEBHOOK_URL,
  publicBaseUrl: env.PUBLIC_BASE_URL,
  discordAppId: env.DISCORD_APP_ID
});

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
