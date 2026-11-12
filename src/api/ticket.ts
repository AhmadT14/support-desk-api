import express, { type Request, type Response } from "express";
import { validateBody, validateParameters } from "../middlewares/validate.js";
import { authenticate } from "../middlewares/requireAuth.js";
import { requireRole } from "../middlewares/requireRole.js";
import { ROLE } from "../domain/enums.js";
import { createTicket, getTicket } from "../services/ticketService.js";
import {
  CreateTicketBody,
  TicketIdParameters,
  ticketIdParametersSchema,
  ticketSchema
} from "../domain/schemas.js";
import { AuthUser } from "./auth/jwt.js";

export const ticketRouter = express.Router();

ticketRouter.post(
  "/tickets",
  authenticate,
  requireRole(ROLE.CUSTOMER),
  validateBody(ticketSchema),
  async (req: Request, res: Response) => {
    const ticket = await createTicket(
      req.user as AuthUser,
      req.body as CreateTicketBody
    );
    res.status(201).json(ticket);
  }
);

ticketRouter.get(
  "/tickets/:id",
  authenticate,
  validateParameters(ticketIdParametersSchema),
  async (req: Request, res: Response) => {
    const { id } = req.params as TicketIdParameters;
    const ticketDetails = await getTicket(req.user as AuthUser, id);
    res.status(200).json(ticketDetails);
  }
);
