import { Request, Response, NextFunction } from "express";
import { UnauthorizedError } from "../errors/appErrors.js";
import { jwtConfig } from "../auth/jwtConfig.js";
import { verifyToken } from "../auth/jwt.js";

export function requireAuthFromCookie(
  request: Request,
  _response: Response,
  next: NextFunction
): void {
  const token = (request.cookies as Record<string, string | undefined>)
    .access_token;
  if (!token) {
    throw new UnauthorizedError(
      "Log in first: the access_token cookie is missing"
    );
  }
  request.user = verifyToken(token, jwtConfig);
  next();
}
