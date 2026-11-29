import { Prisma } from "@varta/db";
import type { ErrorRequestHandler } from "express";
import { ZodError } from "zod";

import { AppError, ERROR_CODES } from "../lib/errors";

function isBodyParserError(error: unknown): error is SyntaxError & { type: "entity.parse.failed" } {
  return error instanceof SyntaxError && "type" in error && error.type === "entity.parse.failed";
}

function validationDetails(error: ZodError): Record<string, string> {
  return error.issues.reduce<Record<string, string>>((details, issue) => {
    const key = issue.path.join(".") || "_root";
    details[key] = issue.message;
    return details;
  }, {});
}

export const errorHandler: ErrorRequestHandler = (error, req, res, next) => {
  if (res.headersSent) {
    next(error);
    return;
  }

  const requestId = String(req.id ?? "");

  if (isBodyParserError(error)) {
    req.log.info({ err: error }, "invalid JSON body");
    res.status(ERROR_CODES.VALIDATION_ERROR.status).json({
      error: {
        code: "VALIDATION_ERROR",
        message: ERROR_CODES.VALIDATION_ERROR.message,
        details: { _root: "Invalid JSON body." },
        requestId,
      },
    });
    return;
  }

  if (error instanceof ZodError) {
    req.log.info({ err: error }, "validation failed");
    res.status(ERROR_CODES.VALIDATION_ERROR.status).json({
      error: {
        code: "VALIDATION_ERROR",
        message: ERROR_CODES.VALIDATION_ERROR.message,
        details: validationDetails(error),
        requestId,
      },
    });
    return;
  }

  if (error instanceof AppError) {
    req.log.warn({ err: error }, "request failed");
    res.status(error.status).json({
      error: {
        code: error.code,
        message: error.message,
        details: error.details ?? null,
        requestId,
      },
    });
    return;
  }

  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2002") {
      res.status(ERROR_CODES.CONFLICT.status).json({
        error: {
          code: "CONFLICT",
          message: "Resource already exists.",
          details: null,
          requestId,
        },
      });
      return;
    }

    if (error.code === "P2025") {
      res.status(ERROR_CODES.NOT_FOUND.status).json({
        error: {
          code: "NOT_FOUND",
          message: ERROR_CODES.NOT_FOUND.message,
          details: null,
          requestId,
        },
      });
      return;
    }
  }

  req.log.error({ err: error }, "unhandled error");
  res.status(ERROR_CODES.INTERNAL_ERROR.status).json({
    error: {
      code: "INTERNAL_ERROR",
      message: ERROR_CODES.INTERNAL_ERROR.message,
      details: null,
      requestId,
    },
  });
};
