import type { EntityManager } from "typeorm";
import { ROLE } from "../../domain/enums.js";
import { AppDataSource } from "../config.js";
import { User } from "../entities/User.js";

const repository = AppDataSource.getRepository(User);

export function findUserByEmail(email: string): Promise<User | null> {
  return repository.findOneBy({ email });
}

export async function findOrCreateDiscordCustomer(
  manager: EntityManager,
  discordUserId: string
): Promise<User> {
  await manager.query(
    `INSERT INTO "users" ("discordUserId", "role")
   VALUES ($1, $2)
   ON CONFLICT ("discordUserId") DO NOTHING`,
    [discordUserId, ROLE.CUSTOMER]
  );

  return manager.findOneByOrFail(User, { discordUserId });
}

export async function findDiscordUserId(
  userId: number
): Promise<string | null> {
  const user = await repository.findOneBy({ id: userId });
  return user?.discordUserId ?? null;
}
