export const TICKET_COMMAND_NAME = "ticket";
export const SUBJECT_OPTION = "subject";
export const DETAILS_OPTION = "details";

const CHAT_INPUT_COMMAND = 1;
const STRING_OPTION = 3;

export const ticketCommand = {
  name: TICKET_COMMAND_NAME,
  type: CHAT_INPUT_COMMAND,
  description: "Open a support ticket",
  options: [
    {
      name: SUBJECT_OPTION,
      description: "A short title for the problem",
      type: STRING_OPTION,
      required: true,
      min_length: 1,
      max_length: 200
    },
    {
      name: DETAILS_OPTION,
      description: "What happened, and what you already tried",
      type: STRING_OPTION,
      required: true,
      min_length: 1,
      max_length: 5000
    }
  ]
} as const;
