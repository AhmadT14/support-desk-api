import express, { type Request, type Response } from "express";
import { validateBody } from "../middlewares/validate.js";
import { authenticate } from "../middlewares/requireAuth.js";
import { requireRole } from "../middlewares/requireRole.js";
import { ROLE } from "../domain/enums.js";
import { LogInBody, logInSchema } from "../domain/schemas.js";
import { logIn } from "../services/authService.js";

const router = express.Router();

router.post(
  "/login",
  authenticate,
  requireRole(ROLE.CUSTOMER, ROLE.AGENT),
  validateBody(logInSchema),
  async (req: Request, res: Response) => {
    const token = await logIn(req.body as LogInBody);
    res.status(200).json({ token });
  }
);
