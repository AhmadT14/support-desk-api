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

  const { statusCode, body } = formatError(error);

  if (!(error instanceof AppError) && statusCode >= 500) {
    console.error(error);
  }

  response.status(statusCode).json(body);
}

export function notFoundHandler(request: Request): void {
  throw new RouteNotFoundError(
    `Route ${request.method}:${request.originalUrl} not found`
  );
}
