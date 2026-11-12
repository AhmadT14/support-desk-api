import type { NextFunction, Request, Response } from "express";
import { verifyToken } from "../api/auth/jwt.js";
import { jwtConfig } from "../api/auth/jwtConfig.js";
import { UnauthorizedError } from "../errors/appErrors.js";

export function authenticate(
  request: Request,
  _response: Response,
  next: NextFunction
): void {
  const authorization = request.headers.authorization;

  if (!authorization) {
    throw new UnauthorizedError("Authorization token is required");
  }

  const [scheme, token] = authorization.split(" ");

  if (scheme !== "Bearer" || !token) {
    throw new UnauthorizedError("Invalid authorization header");
  }

  request.user = verifyToken(token, jwtConfig);
  next();
}
