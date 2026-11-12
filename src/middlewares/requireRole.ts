import type { NextFunction, Request, RequestHandler, Response } from "express";
import type { Role } from "../domain/enums.js";
import { ForbiddenError, UnauthorizedError } from "../errors/appErrors.js";

export function requireRole(...allowedRoles: Role[]): RequestHandler {
  return (request: Request, _response: Response, next: NextFunction): void => {
    if (!request.user) {
      throw new UnauthorizedError();
    }

    if (!allowedRoles.includes(request.user.role)) {
      throw new ForbiddenError();
    }

    next();
  };
}
