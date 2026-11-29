import type { RequestHandler } from "express";

import { ERROR_CODES } from "../lib/errors";

export const notFound: RequestHandler = (req, res) => {
  res.status(ERROR_CODES.NOT_FOUND.status).json({
    error: {
      code: "NOT_FOUND",
      message: "Route not found.",
      details: null,
      requestId: String(req.id ?? ""),
    },
  });
};
