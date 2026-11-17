import express, { type Express } from "express";
import { authRouter } from "./api/auth.js";
import { ticketRouter } from "./api/ticket.js";
import { discordRouter } from "./discord/api.js";
import { errorHandler, notFoundHandler } from "./errors/errorhandler.js";
import { AppDataSource } from "./db/config.js";
import { env } from "./config/envValidationSchema.js";

const app: Express = express();
await AppDataSource.initialize();

app.get("/health", (_req, res) => {
  res.status(200).json({ status: "ok" });
});
app.use(discordRouter);
app.use(express.json());
app.use("/auth", authRouter);
app.use(ticketRouter);
app.use(notFoundHandler);
app.use(errorHandler);

app.listen(env.PORT, () => {
  console.log(`Server is running on port ${String(env.PORT)}`);
});
