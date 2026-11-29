import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { z } from "zod";

import { createApp } from "../src/app";
import { errorHandler } from "../src/http/error-handler";
import { AppError } from "../src/lib/errors";
import { httpLogger } from "../src/lib/logger";

const app = createApp();

const errorApp = express();
errorApp.use(httpLogger);
errorApp.get("/validation", () => {
  z.object({ name: z.string().min(1) }).parse({ name: "" });
});
errorApp.get("/unauthorized", () => {
  throw new AppError("UNAUTHENTICATED");
});
errorApp.get("/boom", () => {
  throw new Error("boom");
});
errorApp.use(errorHandler);

describe("app", () => {
  it("serves the health route with a request id", async () => {
    const response = await request(app).get("/");

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ data: { status: "ok" } });
    expect(response.headers["x-request-id"]).toBeTruthy();
  });

  it("returns the error envelope for unknown routes", async () => {
    const response = await request(app).get("/missing");

    expect(response.status).toBe(404);
    expect(response.body.error).toMatchObject({
      code: "NOT_FOUND",
      message: "Route not found.",
      details: null,
    });
    expect(response.body.error.requestId).toBe(response.headers["x-request-id"]);
  });

  it("sets baseline security headers", async () => {
    const response = await request(app).get("/");

    expect(response.headers["x-content-type-options"]).toBe("nosniff");
  });
});

describe("error handler", () => {
  it("maps Zod errors to 400", async () => {
    const response = await request(errorApp).get("/validation");

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
    expect(response.body.error.details.name).toBeDefined();
  });

  it("maps AppError to its status and code", async () => {
    const response = await request(errorApp).get("/unauthorized");

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("UNAUTHENTICATED");
  });

  it("does not leak unexpected errors", async () => {
    const response = await request(errorApp).get("/boom");

    expect(response.status).toBe(500);
    expect(response.body.error).toMatchObject({
      code: "INTERNAL_ERROR",
      message: "Something went wrong.",
      details: null,
    });
  });
});
