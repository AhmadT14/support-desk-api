import { ZodError } from "zod";
import { AppError } from "./appErrors.js";
import { ERROR_CODES, type ErrorCode } from "../domain/constants.js";

const STATUS_BY_CODE: Record<ErrorCode, number> = {
  VALIDATION_ERROR: 400,
  UNAUTHORIZED: 401,
  INVALID_SIGNATURE: 401,
  FORBIDDEN: 403,
  TICKET_NOT_FOUND: 404,
  DEAD_LETTER_NOT_FOUND: 404,
  EMAIL_TAKEN: 409,
  INVALID_STATUS_CHANGE: 409,
  ALREADY_REPLAYED: 409,
  RATE_LIMITED: 429,
  DEPENDENCY_UNAVAILABLE: 503,
  INTERNAL_ERROR: 500,
  NOT_FOUND: 404
};

type ErrorBody = {
  error: {
    code: string;
    message: string;
    details: unknown;
  };
};

export type FormattedError = {
  statusCode: number;
  body: ErrorBody;
};

export function formatError(error: unknown): FormattedError {
  if (error instanceof AppError) {
    return {
      statusCode: STATUS_BY_CODE[error.code],
      body: {
        error: {
          code: error.code,
          message: error.message,
          details: error.details
        }
      }
    };
  }

  if (error instanceof ZodError) {
    return internalError();
  }

  if (isErrorLike(error)) {
    const statusCode = normaliseStatus(error.statusCode);
    if (statusCode >= 500) {
      return internalError();
    }

    return {
      statusCode,
      body: {
        error: {
          code: error.code ?? "ERROR",
          message: error.message,
          details: {}
        }
      }
    };
  }

  return internalError();
}

function internalError(): FormattedError {
  return {
    statusCode: STATUS_BY_CODE.INTERNAL_ERROR,
    body: {
      error: {
        code: ERROR_CODES.INTERNAL_ERROR,
        message: "Internal Server Error",
        details: {}
      }
    }
  };
}

function normaliseStatus(statusCode: number | undefined): number {
  if (statusCode === undefined || statusCode < 400 || statusCode > 599) {
    return 500;
  }

  return statusCode;
}

type ErrorLike = {
  code?: string;
  statusCode?: number;
  message: string;
};

function isErrorLike(error: unknown): error is ErrorLike {
  if (typeof error !== "object" || error === null || !("message" in error)) {
    return false;
  }

  return typeof error.message === "string";
}
