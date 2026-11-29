import type { Request, Response } from "express";
import { rateLimit } from "express-rate-limit";

import { ERROR_CODES } from "../lib/errors";

function limitHandler(req: Request, res: Response) {
  res.status(ERROR_CODES.RATE_LIMITED.status).json({
    error: {
      code: "RATE_LIMITED",
      message: ERROR_CODES.RATE_LIMITED.message,
      details: null,
      requestId: String(req.id ?? ""),
    },
  });
}

export const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 300,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  handler: limitHandler,
});

export const sensitiveLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  handler: limitHandler,
});
