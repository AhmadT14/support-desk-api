import { signToken } from "../api/auth/jwt.js";
import { jwtConfig } from "../api/auth/jwtConfig.js";
import { verifyPassword } from "../api/auth/password.js";
import { findUserByEmail } from "../db/repositories/userRepository.js";
import type { LogInBody } from "../domain/schemas.js";
import { UnauthorizedError } from "../errors/appErrors.js";

const INVALID_LOGIN_MESSAGE = "Invalid email or password";

export async function logIn(body: LogInBody): Promise<string> {
  const user = await findUserByEmail(body.email);

  if (!user?.passwordHash) {
    throw new UnauthorizedError(INVALID_LOGIN_MESSAGE);
  }

  const passwordMatches = await verifyPassword(
    body.password,
    user.passwordHash
  );

  if (!passwordMatches) {
    throw new UnauthorizedError(INVALID_LOGIN_MESSAGE);
  }

  return signToken({ id: user.id, role: user.role }, jwtConfig);
}
