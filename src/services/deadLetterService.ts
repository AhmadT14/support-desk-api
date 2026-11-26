import { v5 as uuidv5 } from "uuid";
import { z } from "zod";
import { publishToQueue, type DeadMessage } from "../bus/eventBus.js";
import { AppDataSource } from "../db/config.js";
import {
  findDeadLetterForUpdate,
  findDeadLetters,
  markReplayed,
  saveDeadLetter
} from "../db/repositories/deadLetterRepository.js";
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

const envelopeSchema = z.object({
  id: z.uuid(),
  type: z.string()
});

function readBody(message: DeadMessage): {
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

export async function recordDeadLetter(message: DeadMessage): Promise<void> {
  const body = readBody(message);
  const { queue, reason } = message;

  await saveDeadLetter({ ...body, queue, reason });
  console.info(`dead-letters: saved ${body.eventId} from ${queue} (${reason})`);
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
