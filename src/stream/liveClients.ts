import type { Response } from "express";
import type { AuthUser } from "../auth/jwt.js";
import {
  findEventsForStream,
  findMaxEventId
} from "../db/repositories/eventLogRepository.js";
import { errorMessage } from "../errors/errorMessage.js";
import { once } from "node:events";

export interface StreamClient {
  user: AuthUser;
  res: Response;
  lastSentId: number;
  draining: boolean;
  dirty: boolean;
}
const clients = new Set<StreamClient>();
function isGone(res: Response): boolean {
  return res.destroyed || res.writableEnded;
}

async function writeOrWait(res: Response, chunk: string): Promise<boolean> {
  if (res.write(chunk)) return true;
  const stop = new AbortController();
  try {
    await Promise.race([
      once(res, "drain", { signal: stop.signal }),
      once(res, "close", { signal: stop.signal })
    ]);
  } finally {
    stop.abort();
  }
  return !isGone(res);
}

export async function drain(client: StreamClient): Promise<void> {
  if (client.draining) {
    client.dirty = true;
    return;
  }
  client.draining = true;
  try {
    do {
      if (isGone(client.res)) break;
      client.dirty = false;
      const maxId = await findMaxEventId();
      if (client.lastSentId > maxId) client.lastSentId = maxId;
      const upTo = Math.min(maxId, client.lastSentId + 500);
      if (upTo <= client.lastSentId) break;

      const rows = await findEventsForStream(
        client.user,
        client.lastSentId,
        upTo
      );
      if (isGone(client.res)) break;

      const chunk =
        rows
          .map(
            (row) =>
              `id: ${row.id}\nevent: ${row.type}\ndata: ${JSON.stringify(row.payload)}\n\n`
          )
          .join("") + `id: ${String(upTo)}\n\n`;
      if (!(await writeOrWait(client.res, chunk))) break;

      client.lastSentId = upTo;
      if (upTo < maxId) client.dirty = true;
    } while (client.dirty);
  } finally {
    client.draining = false;
  }
}

export function drainAll(): void {
  for (const client of clients) {
    drain(client).catch((error: unknown) => {
      console.error("stream: drain failed:", errorMessage(error));
    });
  }
}

export function addClient(client: StreamClient): void {
  clients.add(client);
}
export function removeClient(client: StreamClient): void {
  clients.delete(client);
}

export function closeAllClients(): void {
  for (const client of clients) client.res.end();
  clients.clear();
}

setInterval(() => {
  for (const client of clients) client.res.write(": heartbeat\n\n");
  drainAll();
}, 15_000).unref();
