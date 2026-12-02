import "reflect-metadata";
import { DataSource } from "typeorm";
import { User } from "./entities/User.js";
import { AgentSkill } from "./entities/AgentSkill.js";
import { Ticket } from "./entities/Ticket.js";
import { TicketMessage } from "./entities/TicketMessage.js";
import { TriageResult } from "./entities/TriageResult.js";
import { AiCall } from "./entities/AiCall.js";
import { ProcessedEvent } from "./entities/ProcessedEvent.js";
import { EventLog } from "./entities/EventLog.js";
import { DeadLetter } from "./entities/DeadLetter.js";
import { databaseEnvSchema } from "../config/databaseEnvValidationSchema.js";
import { parseEnv } from "../config/parseEnv.js";
import { OutBox } from "./entities/OutBox.js";

const databaseEnv = parseEnv(databaseEnvSchema);

export const AppDataSource = new DataSource({
  type: "postgres",
  host: databaseEnv.DB_HOST,
  port: databaseEnv.DB_PORT,
  username: databaseEnv.DB_USERNAME,
  password: databaseEnv.DB_PASSWORD,
  database: databaseEnv.DB_NAME,
  uuidExtension: "pgcrypto",
  entities: [
    User,
    AgentSkill,
    Ticket,
    TicketMessage,
    TriageResult,
    AiCall,
    ProcessedEvent,
    EventLog,
    DeadLetter,
    OutBox
  ],
  migrations: ["dist/db/migrations/*.js"],
  synchronize: false,
  extra: {
    max: 10,
    connectionTimeoutMillis: 5000,
    statement_timeout: 10000,
    lock_timeout: 5000,
    idle_in_transaction_session_timeout: 30000
  }
});
