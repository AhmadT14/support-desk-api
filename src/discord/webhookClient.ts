import {
  DependencyUnavailable,
  DiscordRejectedError
} from "../errors/appErrors.js";
import type { WebhookMessage } from "./alerts.js";

const MAX_ATTEMPTS = 5;
const MAX_RETRY_AFTER_S = 10;

export async function sendWebhook(
  url: string,
  message: WebhookMessage,
  sleep: (ms: number) => Promise<void> = (ms) =>
    new Promise((r) => setTimeout(r, ms))
): Promise<void> {
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    let response: Response;
    try {
      response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(message),
        signal: AbortSignal.timeout(5000)
      });
    } catch {
      throw new DependencyUnavailable("Discord is not reachable");
    }
    if (response.ok) return;

    const isLastAttempt = attempt === MAX_ATTEMPTS;

    if (response.status === 429) {
      const body = (await response.json()) as { retry_after?: number };
      const retryAfter = body.retry_after ?? 1;
      if (retryAfter > MAX_RETRY_AFTER_S || isLastAttempt) {
        throw new DependencyUnavailable("Discord is rate limiting us");
      }
      await sleep(retryAfter * 1000);
      continue;
    }
    if (response.status >= 500) {
      if (isLastAttempt) break;
      await sleep(1000 * attempt);
      continue;
    }
    throw new DiscordRejectedError(response.status);
  }
  throw new DependencyUnavailable("Discord is not available");
}
