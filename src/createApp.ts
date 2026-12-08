import express, { type Express } from "express";
import { adminRouter } from "./api/admin.js";
import { authRouter } from "./api/auth.js";
import { healthRouter } from "./api/health.js";
import { ticketRouter } from "./api/ticket.js";
import { discordRouter } from "./api/discord.js";
import { errorHandler, notFoundHandler } from "./errors/errorhandler.js";
import cookieParser from "cookie-parser";
import { eventsRouter } from "./api/events.js";

export function createApp(): Express {
  const app = express();

  app.use(express.static("public"));
  app.use(healthRouter);
  app.use(discordRouter); // before express.json(): it needs the raw body
  app.use(express.json());
  app.use(cookieParser());
  app.use("/auth", authRouter);
  app.use(ticketRouter);
  app.use("/admin", adminRouter);
  app.use(eventsRouter);
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
