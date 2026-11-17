import type { EntityManager } from "typeorm";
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
  await manager
    .createQueryBuilder()
    .insert()
    .into(User)
    .values({ discordUserId, role: "customer" })
    .orIgnore()
    .execute();

  return manager.findOneByOrFail(User, { discordUserId });
}
