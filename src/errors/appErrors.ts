import { ERROR_CODES, type ErrorCode } from "../domain/constants.js";

export class AppError extends Error {
  constructor(
    message: string,
    public readonly code: ErrorCode,
    public readonly details: unknown = {}
  ) {
    super(message);
    this.name = new.target.name;
  }
}

export class ValidationError extends AppError {
  constructor(message: string, details?: unknown) {
    super(message, ERROR_CODES.VALIDATION_ERROR, details);
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = "Authentication required") {
    super(message, ERROR_CODES.UNAUTHORIZED);
  }
}

export class InvalidSignatureError extends AppError {
  constructor(message = "Invalid request signature") {
    super(message, ERROR_CODES.INVALID_SIGNATURE);
  }
}

export class ForbiddenError extends AppError {
  constructor(message = "You are not allowed to do this") {
    super(message, ERROR_CODES.FORBIDDEN);
  }
}

export class RouteNotFoundError extends AppError {
  constructor(message: string) {
    super(message, ERROR_CODES.NOT_FOUND);
  }
}

export class TicketNotFoundError extends AppError {
  constructor(message = "Ticket not found") {
    super(message, ERROR_CODES.TICKET_NOT_FOUND);
  }
}

export class DeadLetterNotFoundError extends AppError {
  constructor(message = "Dead letter not found") {
    super(message, ERROR_CODES.DEAD_LETTER_NOT_FOUND);
  }
}

export class EmailTakenError extends AppError {
  constructor(message = "Email is already registered") {
    super(message, ERROR_CODES.EMAIL_TAKEN);
  }
}

export class InvalidStatusChangeError extends AppError {
  constructor(message: string) {
    super(message, ERROR_CODES.INVALID_STATUS_CHANGE);
  }
}

export class AlreadyReplayedError extends AppError {
  constructor(message = "Dead letter was already replayed") {
    super(message, ERROR_CODES.ALREADY_REPLAYED);
  }
}

export class RateLimitedError extends AppError {
  constructor(message = "Too many requests, try again later") {
    super(message, ERROR_CODES.RATE_LIMITED);
  }
}

export class DependencyUnavailable extends AppError {
  constructor(message = "RabbitMQ is not available") {
    super(message, ERROR_CODES.DEPENDENCY_UNAVAILABLE);
  }
}

export class DiscordRejectedError extends Error {
  constructor(public readonly status: number) {
    super(`Discord rejected the message: ${String(status)}`);
  }
}
