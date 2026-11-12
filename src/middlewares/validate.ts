import type { NextFunction, Request, RequestHandler, Response } from "express";
import type { ZodType } from "zod";
import { ValidationError } from "../errors/appErrors.js";

type RequestPart = "body" | "params" | "query";

function validate(part: RequestPart, schema: ZodType): RequestHandler {
  return (request: Request, _response: Response, next: NextFunction): void => {
    const result = schema.safeParse(request[part]);

    if (!result.success) {
      throw new ValidationError(`Invalid request ${part}`, {
        issues: result.error.issues.map((issue) => ({
          path: issue.path.map(String).join("."),
          message: issue.message
        }))
      });
    }

    Object.defineProperty(request, part, {
      value: result.data,
      writable: true,
      configurable: true,
      enumerable: true
    });

    next();
  };
}

export function validateBody(schema: ZodType): RequestHandler {
  return validate("body", schema);
}

export function validateParameters(schema: ZodType): RequestHandler {
  return validate("params", schema);
}

export function validateQuery(schema: ZodType): RequestHandler {
  return validate("query", schema);
}
