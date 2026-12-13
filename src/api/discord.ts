import express, { type Request, type Response } from "express";
import {
  InteractionResponseFlags,
  InteractionResponseType,
  InteractionType
} from "discord-interactions";
import { createTicketSchema } from "../domain/schemas.js";
import { createDiscordTicket } from "../services/ticketService.js";
import {
  DETAILS_OPTION,
  SUBJECT_OPTION,
  TICKET_COMMAND_NAME
} from "../discord/commands.js";
import { interactionSchema, type Interaction } from "../discord/schemas.js";
import { verifyDiscordSignature } from "../discord/verifySignature.js";
import { validate } from "../middlewares/validate.js";
import { ForbiddenError } from "../errors/appErrors.js";

export const discordRouter = express.Router();

const PING: number = InteractionType.PING;
const APPLICATION_COMMAND: number = InteractionType.APPLICATION_COMMAND;

function ephemeral(content: string) {
  return {
    type: InteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE,
    data: { content, flags: InteractionResponseFlags.EPHEMERAL }
  };
}

function shortTicketId(ticketId: string): string {
  return `#${ticketId.slice(0, 4).toUpperCase()}`;
}

function optionValue(interaction: Interaction, name: string): unknown {
  return interaction.data?.options?.find((option) => option.name === name)
    ?.value;
}

discordRouter.post(
  "/discord/interactions",
  express.raw({ type: "application/json" }),
  verifyDiscordSignature,
  validate({ body: interactionSchema }),
  async (req: Request, res: Response) => {
    const interaction = req.body as Interaction;

    if (interaction.type === PING) {
      res.json({ type: InteractionResponseType.PONG });
      return;
    }

    const discordUserId = interaction.member?.user.id ?? interaction.user?.id;

    if (
      interaction.type !== APPLICATION_COMMAND ||
      interaction.data?.name !== TICKET_COMMAND_NAME ||
      !discordUserId ||
      !interaction.token
    ) {
      res.json(ephemeral("Sorry, I don't know that command."));
      return;
    }

    const input = createTicketSchema.safeParse({
      subject: optionValue(interaction, SUBJECT_OPTION),
      body: optionValue(interaction, DETAILS_OPTION)
    });

    if (!input.success) {
      res.json(
        ephemeral(
          "Please give a subject (up to 200 characters) and details (up to 5000 characters)."
        )
      );
      return;
    }

    let ticket;
    try {
      ticket = await createDiscordTicket({
        discordUserId,
        interactionId: interaction.id,
        interactionToken: interaction.token,
        subject: input.data.subject,
        body: input.data.body
      });
    } catch (error) {
      if (error instanceof ForbiddenError) {
        res.json(ephemeral("Staff accounts can't open tickets with /ticket."));
        return;
      }
      throw error;
    }

    res.json(
      ephemeral(
        `Ticket ${shortTicketId(ticket.id)} created. We'll reply here soon.`
      )
    );
  }
);
