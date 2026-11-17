import type { NextFunction, Request, RequestHandler, Response } from "express";
import type { ZodType } from "zod";
import { ValidationError } from "../errors/appErrors.js";

type RequestPart = "body" | "params" | "query";

export type RequestSchemas = Partial<Record<RequestPart, ZodType>>;

const PARTS: RequestPart[] = ["params", "query", "body"];

export function validate(schemas: RequestSchemas): RequestHandler {
  return (request: Request, _response: Response, next: NextFunction): void => {
    for (const part of PARTS) {
      const schema = schemas[part];

      if (!schema) {
        continue;
      }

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
    }

    next();
  };
}
