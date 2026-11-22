import { generateKeyPairSync, sign, type KeyObject } from "node:crypto";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { createApp } from "../../src/createApp.js";
import { AppDataSource } from "../../src/db/config.js";
import { Ticket } from "../../src/db/entities/Ticket.js";
import { TicketMessage } from "../../src/db/entities/TicketMessage.js";
import { User } from "../../src/db/entities/User.js";

const keys = await vi.hoisted(async () => {
  const crypto = await import("node:crypto");
  const pair = crypto.generateKeyPairSync("ed25519");
  const jwk = pair.publicKey.export({ format: "jwk" });
  process.env.DISCORD_PUBLIC_KEY = Buffer.from(
    jwk.x ?? "",
    "base64url"
  ).toString("hex");
  return pair;
});

const app = createApp();

const PING = { id: "ping-1", type: 1 };

function ticketCommand(interactionId: string) {
  return {
    id: interactionId,
    type: 2,
    token: "interaction-token",
    member: { user: { id: "discord-user-1" } },
    data: {
      name: "ticket",
      options: [
        { name: "subject", value: "Cannot log in" },
        { name: "details", value: "The login page keeps loading" }
      ]
    }
  };
}

function signature(
  timestamp: string,
  rawBody: string,
  privateKey: KeyObject = keys.privateKey
): string {
  return sign(null, Buffer.from(timestamp + rawBody), privateKey).toString(
    "hex"
  );
}

function postInteraction(
  rawBody: string,
  headers: { signature?: string; timestamp?: string }
) {
  const call = request(app)
    .post("/discord/interactions")
    .set("Content-Type", "application/json");
  if (headers.signature) call.set("X-Signature-Ed25519", headers.signature);
  if (headers.timestamp) call.set("X-Signature-Timestamp", headers.timestamp);
  return call.send(rawBody);
}

function postSigned(payload: unknown) {
  const rawBody = JSON.stringify(payload);
  const timestamp = String(Math.floor(Date.now() / 1000));
  return postInteraction(rawBody, {
    timestamp,
    signature: signature(timestamp, rawBody)
  });
}

describe("POST /discord/interactions", () => {
  it("answers a signed PING with PONG", async () => {
    const response = await postSigned(PING);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ type: 1 });
  });

  it("creates a ticket for a signed /ticket command", async () => {
    const response = await postSigned(ticketCommand("interaction-1"));

    expect(response.status).toBe(200);
    expect(await AppDataSource.getRepository(Ticket).count()).toBe(1);
  });

  it("rejects a body signed with a different key", async () => {
    const otherKey = generateKeyPairSync("ed25519").privateKey;
    const rawBody = JSON.stringify(ticketCommand("interaction-1"));
    const timestamp = String(Math.floor(Date.now() / 1000));

    const response = await postInteraction(rawBody, {
      timestamp,
      signature: signature(timestamp, rawBody, otherKey)
    });

    expect(response.status).toBe(401);
    expect(response.body).toMatchObject({
      error: { code: "INVALID_SIGNATURE" }
    });
    expect(await AppDataSource.getRepository(Ticket).count()).toBe(0);
  });

  it("rejects a body that was changed after signing", async () => {
    const signedBody = JSON.stringify(ticketCommand("interaction-1"));
    const tamperedBody = signedBody.replace("Cannot log in", "Refund me now");
    const timestamp = String(Math.floor(Date.now() / 1000));

    const response = await postInteraction(tamperedBody, {
      timestamp,
      signature: signature(timestamp, signedBody)
    });

    expect(response.status).toBe(401);
    expect(await AppDataSource.getRepository(Ticket).count()).toBe(0);
  });

  it("validates a signed body that doesn't match the interaction schema", async () => {
    const response = await postSigned({ type: 1 });

    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({
      error: {
        code: "VALIDATION_ERROR",
        details: { issues: [{ path: "id" }] }
      }
    });
  });

  it("rejects a request without signature headers", async () => {
    const response = await postInteraction(JSON.stringify(PING), {});

    expect(response.status).toBe(401);
  });

  it("creates one ticket and one message when the same interaction arrives twice", async () => {
    const first = await postSigned(ticketCommand("interaction-dup"));
    const second = await postSigned(ticketCommand("interaction-dup"));

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(second.body).toEqual(first.body);
    expect(await AppDataSource.getRepository(Ticket).count()).toBe(1);
    expect(await AppDataSource.getRepository(TicketMessage).count()).toBe(1);
  });

  it("reuses the customer when the same Discord user opens a second ticket", async () => {
    const first = await postSigned(ticketCommand("interaction-a"));
    const second = await postSigned(ticketCommand("interaction-b"));

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);

    const users = await AppDataSource.getRepository(User).findBy({
      discordUserId: "discord-user-1"
    });
    const tickets = await AppDataSource.getRepository(Ticket).find();

    expect(users).toHaveLength(1);
    expect(tickets).toHaveLength(2);
    expect(tickets.map((ticket) => ticket.customerId)).toEqual([
      users[0]?.id,
      users[0]?.id
    ]);
    expect(await AppDataSource.getRepository(TicketMessage).count()).toBe(2);
  });
});
