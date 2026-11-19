import { v5 as uuidv5 } from "uuid";
import { z } from "zod";
import { publishToQueue, type RawMessage } from "../bus/eventBus.js";
import { AppDataSource } from "../db/config.js";
import {
  findDeadLetterForUpdate,
  findDeadLetters,
  markReplayed,
  saveDeadLetter
} from "../db/repositories/deadLetterRepository.js";
import type { DeadLetterReason } from "../domain/enums.js";
import {
  deadLetterResponseSchema,
  type DeadLetterListResponse,
  type DeadLetterQuery,
  type DeadLetterResponse
} from "../domain/schemas.js";
import {
  AlreadyReplayedError,
  DeadLetterNotFoundError
} from "../errors/appErrors.js";

const MALFORMED_MESSAGE_NAMESPACE = "9a1c4e7b-2d3f-4b8a-9c6e-5f0a1b2c3d4e";

const xDeathSchema = z.array(
  z.object({
    queue: z.string(),
    reason: z.string(),
    count: z.coerce.number().int()
  })
);

const envelopeSchema = z.object({
  id: z.uuid(),
  type: z.string()
});

function readDeath(headers: Record<string, unknown>): {
  queue: string;
  reason: DeadLetterReason;
  count: number;
} {
  const deaths = xDeathSchema.safeParse(headers["x-death"]);
  const latest = deaths.success ? deaths.data[0] : undefined;

  const lastDeathQueue = headers["x-last-death-queue"];

  return {
    queue:
      latest?.queue ??
      (typeof lastDeathQueue === "string" ? lastDeathQueue : "unknown"),
    reason:
      (latest?.reason ?? headers["x-last-death-reason"]) === "delivery_limit"
        ? "delivery_limit"
        : "rejected",
    count: latest?.count ?? 1
  };
}

function readBody(message: RawMessage): {
  eventId: string;
  type: string;
  payload: Record<string, unknown>;
} {
  let body: unknown;
  try {
    body = JSON.parse(message.content);
  } catch {
    body = undefined;
  }

  const envelope = envelopeSchema.safeParse(body);
  if (envelope.success) {
    return {
      eventId: envelope.data.id,
      type: envelope.data.type,
      payload: body as Record<string, unknown>
    };
  }

  const messageId = z.uuid().safeParse(message.messageId);
  return {
    eventId: messageId.success
      ? messageId.data
      : uuidv5(message.content, MALFORMED_MESSAGE_NAMESPACE),
    type: "unknown",
    payload:
      typeof body === "object" && body !== null && !Array.isArray(body)
        ? (body as Record<string, unknown>)
        : { raw: message.content }
  };
}

export async function recordDeadLetter(message: RawMessage): Promise<void> {
  const death = readDeath(message.headers);
  const body = readBody(message);

  await saveDeadLetter({ ...body, ...death });
  console.info(
    `dead-letters: saved ${body.eventId} from ${death.queue} (${death.reason}, ${String(death.count)})`
  );
}

export async function listDeadLetters(
  query: DeadLetterQuery
): Promise<DeadLetterListResponse> {
  const [deadLetters, total] = await findDeadLetters(query.page, query.limit);

  return {
    items: deadLetters.map((deadLetter) =>
      deadLetterResponseSchema.parse(deadLetter)
    ),
    page: query.page,
    limit: query.limit,
    total
  };
}

export async function replayDeadLetter(
  id: number
): Promise<DeadLetterResponse> {
  const replayed = await AppDataSource.transaction(async (manager) => {
    const deadLetter = await findDeadLetterForUpdate(manager, id);

    if (!deadLetter) {
      throw new DeadLetterNotFoundError();
    }

    if (deadLetter.replayedAt) {
      throw new AlreadyReplayedError();
    }

    await publishToQueue(
      deadLetter.queue,
      deadLetter.payload,
      deadLetter.eventId
    );

    return markReplayed(manager, deadLetter);
  });

  return deadLetterResponseSchema.parse(replayed);
}
