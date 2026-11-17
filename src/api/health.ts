import express, { type Request, type Response } from "express";
import { checkHealth } from "../services/healthService.js";

export const healthRouter = express.Router();

healthRouter.get("/health", async (_req: Request, res: Response) => {
  const report = await checkHealth();
  const allUp = report.postgres === "up" && report.rabbitmq === "up";

  res.status(allUp ? 200 : 503).json(report);
});
