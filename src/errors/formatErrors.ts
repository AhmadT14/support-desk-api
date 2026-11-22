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
  PAYLOAD_TOO_LARGE: 413,
  RATE_LIMITED: 429,
  DEPENDENCY_UNAVAILABLE: 503,
  INTERNAL_ERROR: 500,
  NOT_FOUND: 404
};

const BODY_PARSER_ERRORS: Record<string, { code: ErrorCode; message: string }> =
  {
    "entity.parse.failed": {
      code: ERROR_CODES.VALIDATION_ERROR,
      message: "Request body is not valid JSON"
    },
    "entity.too.large": {
      code: ERROR_CODES.PAYLOAD_TOO_LARGE,
      message: "Request body is too large"
    }
  };

const UNREADABLE_BODY = {
  code: ERROR_CODES.VALIDATION_ERROR,
  message: "Request body could not be read"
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

function formatted(
  code: ErrorCode,
  message: string,
  details: unknown = {}
): FormattedError {
  return {
    statusCode: STATUS_BY_CODE[code],
    body: { error: { code, message, details } }
  };
}

export function formatError(error: unknown): FormattedError {
  if (error instanceof AppError) {
    return formatted(error.code, error.message, error.details);
  }

  if (error instanceof ZodError) {
    return internalError();
  }

  if (isClientHttpError(error)) {
    const known = error.type ? BODY_PARSER_ERRORS[error.type] : undefined;
    const { code, message } = known ?? UNREADABLE_BODY;
    return formatted(code, message);
  }

  return internalError();
}

function internalError(): FormattedError {
  return formatted(ERROR_CODES.INTERNAL_ERROR, "Internal Server Error");
}

type HttpError = {
  statusCode: number;
  type?: string;
};

function isClientHttpError(error: unknown): error is HttpError {
  if (typeof error !== "object" || error === null) {
    return false;
  }

  const { statusCode } = error as { statusCode?: unknown };
  return (
    typeof statusCode === "number" && statusCode >= 400 && statusCode < 500
  );
}
