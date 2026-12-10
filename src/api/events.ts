import express, { type Request, type Response } from "express";
import { findMaxEventId } from "../db/repositories/eventLogRepository.js";
import { UnauthorizedError, ValidationError } from "../errors/appErrors.js";
import { requireAuthFromCookie } from "../middlewares/requireAuthFromCookie.js";
import { requireRole } from "../middlewares/requireRole.js";
import {
  addClient,
  drain,
  removeClient,
  type StreamClient
} from "../stream/liveClients.js";
import { errorMessage } from "../errors/errorMessage.js";

export const eventsRouter = express.Router();

eventsRouter.get(
  "/events/stream",
  requireAuthFromCookie,
  requireRole("agent", "admin"),
  async (req: Request, res: Response) => {
    if (!req.user) {
      throw new UnauthorizedError();
    }
    const header = req.get("Last-Event-ID");
    if (header !== undefined && !/^\d+$/.test(header)) {
      throw new ValidationError("Last-Event-ID must be a whole number");
    }
    const lastSentId =
      header === undefined ? await findMaxEventId() : Number(header);
    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive"
    });
    res.write(`id: ${String(lastSentId)}\n\n`);
    const client: StreamClient = {
      user: req.user,
      res,
      lastSentId,
      draining: false,
      dirty: false
    };
    addClient(client);
    req.on("close", () => {
      removeClient(client);
    });
    drain(client).catch((error: unknown) => {
      console.error("stream: catch-up failed:", errorMessage(error));
    });
  }
);
