import express, { type Request, type Response } from "express";
import { validate } from "../middlewares/validate.js";
import { requireAuth } from "../middlewares/requireAuth.js";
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
  createTicketSchema
} from "../domain/schemas.js";
import { AuthUser } from "../auth/jwt.js";

export const ticketRouter = express.Router();

ticketRouter.post(
  "/tickets",
  requireAuth,
  requireRole(ROLE.CUSTOMER),
  validate({ body: createTicketSchema }),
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
  requireAuth,
  validate({ params: ticketIdParametersSchema }),
  async (req: Request, res: Response) => {
    const { id } = req.params as TicketIdParameters;
    const ticketDetails = await getTicket(req.user as AuthUser, id);
    res.status(200).json(ticketDetails);
  }
);

ticketRouter.get(
  "/tickets",
  requireAuth,
  validate({ query: ticketQuerySchema }),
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
  requireAuth,
  requireRole(ROLE.CUSTOMER, ROLE.AGENT),
  validate({
    params: ticketIdParametersSchema,
    body: createTicketMessageSchema
  }),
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
  requireAuth,
  requireRole(ROLE.AGENT, ROLE.ADMIN),
  validate({
    params: ticketIdParametersSchema,
    body: changeTicketStatusSchema
  }),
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
