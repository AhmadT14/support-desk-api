import jwt from "jsonwebtoken";
import { z } from "zod";
import { ROLES, type Role } from "../../domain/enums.js";
import { UnauthorizedError } from "../../errors/appErrors.js";

const ALGORITHM = "HS256";

export interface AuthUser {
  id: number;
  role: Role;
}

export interface JwtConfig {
  secret: string;
  expiresIn: string;
}

const payloadSchema = z.object({
  sub: z.string().regex(/^\d+$/),
  role: z.enum(ROLES)
});

const INVALID_TOKEN_MESSAGE = "Invalid or expired token";

export function signToken(user: AuthUser, config: JwtConfig): string {
  return jwt.sign({ role: user.role }, config.secret, {
    algorithm: ALGORITHM,
    subject: String(user.id),
    expiresIn: config.expiresIn as NonNullable<jwt.SignOptions["expiresIn"]>
  });
}

export function verifyToken(token: string, config: JwtConfig): AuthUser {
  let decoded: unknown;
  try {
    decoded = jwt.verify(token, config.secret, { algorithms: [ALGORITHM] });
  } catch {
    throw new UnauthorizedError(INVALID_TOKEN_MESSAGE);
  }

  const result = payloadSchema.safeParse(decoded);
  if (!result.success) {
    throw new UnauthorizedError(INVALID_TOKEN_MESSAGE);
  }

  return { id: Number(result.data.sub), role: result.data.role };
}
