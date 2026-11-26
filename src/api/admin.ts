import express, { type Request, type Response } from "express";
import { ROLE } from "../domain/enums.js";
import {
  AiUsageQuery,
  aiUsageQuerySchema,
  deadLetterIdParametersSchema,
  deadLetterQuerySchema,
  type DeadLetterIdParameters,
  type DeadLetterQuery
} from "../domain/schemas.js";
import { requireAuth } from "../middlewares/requireAuth.js";
import { requireRole } from "../middlewares/requireRole.js";
import { validate } from "../middlewares/validate.js";
import {
  listDeadLetters,
  replayDeadLetter
} from "../services/deadLetterService.js";
import { getAiUsage } from "../services/aiUsageService.js";

export const adminRouter = express.Router();

adminRouter.use(requireAuth, requireRole(ROLE.ADMIN));

adminRouter.get(
  "/dead-letters",
  validate({ query: deadLetterQuerySchema }),
  async (req: Request, res: Response) => {
    const deadLetters = await listDeadLetters(
      req.query as unknown as DeadLetterQuery
    );
    res.status(200).json(deadLetters);
  }
);

adminRouter.post(
  "/dead-letters/:id/replay",
  validate({ params: deadLetterIdParametersSchema }),
  async (req: Request, res: Response) => {
    const { id } = req.params as unknown as DeadLetterIdParameters;
    const deadLetter = await replayDeadLetter(id);
    res.status(200).json(deadLetter);
  }
);

adminRouter.get(
  "/ai/usage",
  validate({ query: aiUsageQuerySchema }),
  async (req: Request, res: Response) => {
    const usage = await getAiUsage(req.query as unknown as AiUsageQuery);
    res.status(200).json(usage);
  }
);
