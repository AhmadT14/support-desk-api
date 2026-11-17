import { env } from "../config/envValidationSchema.js";
import { ticketCommand } from "./commands.js";

const response = await fetch(
  `https://discord.com/api/v10/applications/${env.DISCORD_APP_ID}/commands`,
  {
    method: "PUT",
    headers: {
      Authorization: `Bot ${env.DISCORD_BOT_TOKEN}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify([ticketCommand])
  }
);

if (!response.ok) {
  console.error(
    `Registering commands failed: ${String(response.status)} ${await response.text()}`
  );
  process.exit(1);
}

console.log(`Registered /${ticketCommand.name}`);
