import express, { type Request, type Response } from "express";
import {
  validateBody,
  validateParameters,
  validateQuery
} from "../middlewares/validate.js";
import { authenticate } from "../middlewares/requireAuth.js";
import { requireRole } from "../middlewares/requireRole.js";
import { ROLE } from "../domain/enums.js";
import {
  changeTicketStatus,
  createTicket,
  createTicketMessage,
  getTicket,
  getTickets
} from "../services/ticketService.js";
import {
  ChangeTicketStatusBody,
  changeTicketStatusSchema,
  CreateTicketBody,
  CreateTicketMessageBody,
  createTicketMessageSchema,
  TicketIdParameters,
  ticketIdParametersSchema,
  TicketQuery,
  ticketQuerySchema,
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

ticketRouter.get(
  "/tickets",
  authenticate,
  validateQuery(ticketQuerySchema),
  async (req: Request, res: Response) => {
    const tickets = await getTickets(
      req.user as AuthUser,
      req.query as unknown as TicketQuery
    );
    res.status(200).json(tickets);
  }
);

ticketRouter.post(
  "/tickets/:id/messages",
  authenticate,
  validateParameters(ticketIdParametersSchema),
  validateBody(createTicketMessageSchema),
  async (req: Request, res: Response) => {
    const { id } = req.params as TicketIdParameters;
    const message = await createTicketMessage(
      req.user as AuthUser,
      id,
      req.body as CreateTicketMessageBody
    );
    res.status(201).json(message);
  }
);

ticketRouter.patch(
  "/tickets/:id/status",
  authenticate,
  requireRole(ROLE.AGENT, ROLE.ADMIN),
  validateParameters(ticketIdParametersSchema),
  validateBody(changeTicketStatusSchema),
  async (req: Request, res: Response) => {
    const { id } = req.params as TicketIdParameters;
    const ticket = await changeTicketStatus(
      req.user as AuthUser,
      id,
      req.body as ChangeTicketStatusBody
    );
    res.status(200).json(ticket);
  }
);
