import { afterEach, describe, expect, it, vi } from "vitest";
import { sendWebhook } from "../../../src/discord/webhookClient.js";
import type { WebhookMessage } from "../../../src/discord/alerts.js";
import {
  DependencyUnavailable,
  DiscordRejectedError
} from "../../../src/errors/appErrors.js";

const URL = "https://discord.test/webhook";
const MESSAGE: WebhookMessage = {
  content: "hi",
  embeds: [],
  allowed_mentions: { users: [] }
};

afterEach(() => {
  vi.unstubAllGlobals();
});

function fakeFetch(...responses: Response[]) {
  const fetchMock = vi.fn();
  for (const response of responses) {
    fetchMock.mockResolvedValueOnce(response);
  }
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

describe("sendWebhook", () => {
  it("returns when Discord accepts the message", async () => {
    const fetchMock = fakeFetch(new Response(null, { status: 204 }));

    await sendWebhook(URL, MESSAGE);

    expect(fetchMock).toHaveBeenCalledOnce();
  });
  it("waits retry_after on 429, then retries", async () => {
    const fetchMock = fakeFetch(
      Response.json({ retry_after: 0.5 }, { status: 429 }),
      new Response(null, { status: 204 })
    );
    const sleep = vi.fn().mockResolvedValue(undefined);

    await sendWebhook(URL, MESSAGE, sleep);

    expect(sleep).toHaveBeenCalledWith(500);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
  it("gives up after 5 rate limits with DependencyUnavailable", async () => {
    const fetchMock = fakeFetch(
      ...Array.from({ length: 5 }, () =>
        Response.json({ retry_after: 0 }, { status: 429 })
      )
    );

    await expect(
      sendWebhook(URL, MESSAGE, async () => {})
    ).rejects.toBeInstanceOf(DependencyUnavailable);
    expect(fetchMock).toHaveBeenCalledTimes(5);
  });
  it("throws DiscordRejectedError on a 4xx, without retrying", async () => {
    const fetchMock = fakeFetch(new Response(null, { status: 404 }));

    const error: unknown = await sendWebhook(URL, MESSAGE).catch(
      (e: unknown) => e
    );

    expect(error).toBeInstanceOf(DiscordRejectedError);
    expect((error as DiscordRejectedError).status).toBe(404);
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("treats a network error as Discord being down", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockRejectedValue(new TypeError("fetch failed"))
    );

    await expect(sendWebhook(URL, MESSAGE)).rejects.toBeInstanceOf(
      DependencyUnavailable
    );
  });
  it("treats a retry_after over 10 s as Discord being down, without waiting", async () => {
    const fetchMock = fakeFetch(
      Response.json({ retry_after: 30 }, { status: 429 })
    );
    const sleep = vi.fn().mockResolvedValue(undefined);

    await expect(sendWebhook(URL, MESSAGE, sleep)).rejects.toBeInstanceOf(
      DependencyUnavailable
    );
    expect(sleep).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("does not sleep after the last 5xx attempt", async () => {
    const fetchMock = fakeFetch(
      ...Array.from({ length: 5 }, () => new Response(null, { status: 503 }))
    );
    const sleep = vi.fn().mockResolvedValue(undefined);

    await expect(sendWebhook(URL, MESSAGE, sleep)).rejects.toBeInstanceOf(
      DependencyUnavailable
    );
    expect(sleep).toHaveBeenCalledTimes(4);
    expect(fetchMock).toHaveBeenCalledTimes(5);
  });
  it("backs off 1 s, 2 s, 3 s on 5xx, then succeeds", async () => {
    const fetchMock = fakeFetch(
      new Response(null, { status: 500 }),
      new Response(null, { status: 502 }),
      new Response(null, { status: 503 }),
      new Response(null, { status: 204 })
    );
    const sleep = vi.fn().mockResolvedValue(undefined);

    await sendWebhook(URL, MESSAGE, sleep);

    expect(sleep.mock.calls).toEqual([[1000], [2000], [3000]]);
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });
});
