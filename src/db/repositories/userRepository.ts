import type { EntityManager } from "typeorm";
import { ROLE } from "../../domain/enums.js";
import { AppDataSource } from "../config.js";
import { User } from "../entities/User.js";
import { ForbiddenError } from "../../errors/appErrors.js";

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

  const user = await manager.findOneBy(User, {
    discordUserId,
    role: ROLE.CUSTOMER
  });
  if (!user) {
    throw new ForbiddenError("Staff accounts can't open tickets with /ticket");
  }
  return user;
}

export async function findDiscordUserId(
  userId: number
): Promise<string | null> {
  const user = await repository.findOneBy({ id: userId });
  return user?.discordUserId ?? null;
}
