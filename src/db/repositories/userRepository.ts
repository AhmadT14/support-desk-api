import { AppDataSource } from "../config.js";
import { User } from "../entities/User.js";

const repository = AppDataSource.getRepository(User);

export function findUserByEmail(email: string): Promise<User | null> {
  return repository.findOneBy({ email });
}
