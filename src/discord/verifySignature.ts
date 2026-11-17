import type { NextFunction, Request, Response } from "express";
import { verifyKey } from "discord-interactions";
import { env } from "../config/envValidationSchema.js";
import { InvalidSignatureError, ValidationError } from "../errors/appErrors.js";
import { interactionSchema } from "./schemas.js";

export async function verifyDiscordSignature(
  request: Request,
  _response: Response,
  next: NextFunction
): Promise<void> {
  const signature = request.get("X-Signature-Ed25519");
  const timestamp = request.get("X-Signature-Timestamp");
  const rawBody: unknown = request.body;

  if (!signature || !timestamp || !Buffer.isBuffer(rawBody)) {
    throw new InvalidSignatureError();
  }

  const isValid = await verifyKey(
    rawBody,
    signature,
    timestamp,
    env.DISCORD_PUBLIC_KEY
  );

  if (!isValid) {
    throw new InvalidSignatureError();
  }

  let json: unknown;
  try {
    json = JSON.parse(rawBody.toString("utf8"));
  } catch {
    throw new ValidationError("Request body is not valid JSON");
  }

  const result = interactionSchema.safeParse(json);
  if (!result.success) {
    throw new ValidationError("Invalid interaction", {
      issues: result.error.issues.map((issue) => ({
        path: issue.path.map(String).join("."),
        message: issue.message
      }))
    });
  }

  request.body = result.data;
  next();
}
