import { randomUUID } from "node:crypto";

import pino from "pino";
import pinoHttp from "pino-http";

import { ENV } from "../env.server";

const isDevelopment = ENV.NODE_ENV === "development";
const isTest = ENV.NODE_ENV === "test";
const safeRequestId = /^[A-Za-z0-9_-]{8,128}$/;

export const logger = pino({
  level: isTest ? "silent" : isDevelopment ? "debug" : "info",
  redact: {
    paths: [
      "req.headers.authorization",
      "req.headers.cookie",
      "res.headers['set-cookie']",
      "password",
      "token",
      "secret",
    ],
    censor: "[REDACTED]",
  },
  transport: isDevelopment
    ? {
        target: "pino-pretty",
        options: {
          colorize: true,
          translateTime: "SYS:standard",
          ignore: "pid,hostname",
        },
      }
    : undefined,
});

export const httpLogger = pinoHttp({
  logger,
  genReqId(req, res) {
    const header = req.headers["x-request-id"];
    const requestId =
      typeof header === "string" && safeRequestId.test(header)
        ? header
        : randomUUID();

    res.setHeader("x-request-id", requestId);
    return requestId;
  },
  customLogLevel(_req, res, error) {
    if (error || res.statusCode >= 500) return "error";
    if (res.statusCode >= 400) return "warn";
    return "info";
  },
  serializers: {
    req(req) {
      return { id: req.id, method: req.method, url: req.url };
    },
    res(res) {
      return { statusCode: res.statusCode };
    },
  },
});
