import { AppError, RouteNotFoundError } from "./appErrors.js";
import { formatError } from "./formatErrors.js";
import { Request, Response, NextFunction } from "express";

export function errorHandler(
  error: unknown,
  request: Request,
  response: Response,
  next: NextFunction
): void {
  if (response.headersSent) {
    next(error);
    return;
  }

  if (!(error instanceof AppError)) {
    console.error(error);
  }

  const { statusCode, body } = formatError(error);
  response.status(statusCode).json(body);
}

export function notFoundHandler(request: Request): void {
  throw new RouteNotFoundError(
    `Route ${request.method}:${request.originalUrl} not found`
  );
}
