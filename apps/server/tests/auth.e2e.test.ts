import express from "express";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { createApp } from "../src/app";
import { errorHandler } from "../src/http/error-handler";
import { getAuth, requireAuth } from "../src/http/middleware/require-auth";
import { httpLogger } from "../src/lib/logger";
import { auth, db } from "../src/services";

const app = createApp();
const origin = "http://localhost:3001";

// The protected route exists only in tests; production does not expose a
// diagnostic authentication endpoint.
const protectedApp = express();
protectedApp.use(httpLogger);
protectedApp.get("/protected", requireAuth, (req, res) => {
  const { userId } = getAuth(req);
  res.status(200).json({ data: { userId } });
});
protectedApp.use(errorHandler);

const prefix = `e2e-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const email = `${prefix}@example.com`;
const password = "Varta-E2E-Password-123!";
const name = "E2E Auth User";

function normalizeUrl(raw: string | undefined): string | null {
  if (!raw) return null;
  try {
    return new URL(raw).toString();
  } catch {
    return null;
  }
}

function configuredDatabaseName(): string | null {
  const raw = process.env.DATABASE_URL;
  if (!raw) return null;

  try {
    const name = decodeURIComponent(new URL(raw).pathname.replace(/^\//, ""));
    return name || null;
  } catch {
    return null;
  }
}

const authE2ERequired = process.env.AUTH_E2E_REQUIRED === "1";
const configuredUrl = normalizeUrl(process.env.DATABASE_URL);
const testDatabaseUrl = normalizeUrl(process.env.TEST_DATABASE_URL);
const databaseName = configuredDatabaseName();
const testDatabase = databaseName?.endsWith("_test") ?? false;

let userId = "";
let signupAgent: ReturnType<typeof request.agent> | undefined;

function setCookies(response: request.Response): string[] {
  const header = response.headers["set-cookie"];
  if (!header) return [];
  return Array.isArray(header) ? header : [header];
}

function cookieName(cookie: string): string {
  return cookie.split(";")[0]?.split("=")[0] ?? "";
}

function cookieAttributes(cookie: string): string {
  return cookie
    .split(";")
    .slice(1)
    .map((part) => part.trim().toLowerCase())
    .join("; ");
}

function cookieHeader(cookies: string[]): string {
  return cookies.map((cookie) => cookie.split(";")[0]).join("; ");
}

describe("Better Auth email/password lifecycle", () => {
  beforeAll(async () => {
    if (!authE2ERequired) {
      throw new Error(
        "Auth E2E tests must be run through `bun run test:auth`, which performs " +
          "database safety validation and preflight checks.",
      );
    }
    if (!configuredUrl || !testDatabaseUrl || configuredUrl !== testDatabaseUrl) {
      throw new Error(
        "Auth E2E tests require DATABASE_URL to match the validated TEST_DATABASE_URL.",
      );
    }
    if (!testDatabase || !databaseName) {
      throw new Error(
        "Auth E2E tests require DATABASE_URL to target a dedicated *_test database. " +
          "Run `bun run test:auth`.",
      );
    }

    const result = await db.$queryRaw<Array<{ db: string }>>`SELECT current_database() AS db`;
    expect(result[0]?.db).toBe(databaseName);

    await db.verification.deleteMany({
      where: { identifier: { startsWith: prefix } },
    });
    await db.user.deleteMany({
      where: { email: { startsWith: prefix } },
    });
  });

  afterAll(async () => {
    await db.verification.deleteMany({
      where: { identifier: { startsWith: prefix } },
    });
    await db.user.deleteMany({
      where: { email: { startsWith: prefix } },
    });
  });

  it("signs up, persists the user/credential account, and returns no password fields", async () => {
    signupAgent = request.agent(app);

    const response = await signupAgent
      .post("/api/auth/sign-up/email")
      .set("Origin", origin)
      .send({ name, email, password });

    expect(response.status).toBe(200);
    expect(Object.keys(response.body)).not.toContain("token");
    expect(Object.keys(response.body)).not.toContain("password");
    expect(Object.keys(response.body)).not.toContain("passwordHash");
    expect(Object.keys(response.body.user)).not.toContain("password");
    expect(Object.keys(response.body.user)).not.toContain("passwordHash");
    expect(response.body.user.email).toBe(email);
    expect(response.body.user.name).toBe(name);

    const user = await db.user.findUnique({ where: { email } });
    expect(user).not.toBeNull();
    expect(user?.email).toBe(email);
    expect(user?.name).toBe(name);
    userId = user!.id;

    const account = await db.account.findFirst({
      where: { userId, providerId: "credential" },
    });
    expect(account?.accountId).toBe(userId);
    expect(account?.providerId).toBe("credential");
    expect(account?.password).toBeTruthy();
    expect(account?.password === password).toBe(false);
    expect((account?.password?.length ?? 0) > 20).toBe(true);

    const session = await db.session.findFirst({ where: { userId } });
    expect(session?.userId).toBe(userId);
    expect(session?.expiresAt.getTime()).toBeGreaterThan(Date.now());
  });

  it("rejects duplicate email signup without creating another user", async () => {
    const response = await request(app)
      .post("/api/auth/sign-up/email")
      .set("Origin", origin)
      .send({ name: "Duplicate", email, password });

    expect(response.status).toBe(422);
    expect(response.body.code).toBe("USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL");
    expect(await db.user.count({ where: { email } })).toBe(1);
  });

  it("signs in with valid credentials and creates a session", async () => {
    const sessionsBefore = await db.session.count({ where: { userId } });
    const agent = request.agent(app);

    const response = await agent
      .post("/api/auth/sign-in/email")
      .set("Origin", origin)
      .send({ email, password });

    expect(response.status).toBe(200);
    expect(response.body.user.email).toBe(email);
    expect(Object.keys(response.body)).not.toContain("token");
    expect(Object.keys(response.body)).not.toContain("password");
    expect(Object.keys(response.body)).not.toContain("passwordHash");
    expect(await db.session.count({ where: { userId } })).toBe(sessionsBefore + 1);

    const cookies = setCookies(response);
    expect(cookies.length).toBeGreaterThan(0);
    expect(cookies.some((cookie) => cookieName(cookie).endsWith("session_token"))).toBe(true);

    const sessionCookie = cookies.find((cookie) => cookieName(cookie).endsWith("session_token"));
    expect(sessionCookie).toBeDefined();
    const attributes = cookieAttributes(sessionCookie!);
    expect(attributes).toContain("httponly");
    expect(attributes).toContain("samesite=lax");
    expect(attributes).toContain("path=/");
    expect(attributes).not.toContain("secure");
    expect(attributes).not.toContain("domain=");

    const sessionResponse = await agent.get("/api/auth/get-session").set("Origin", origin);
    expect(sessionResponse.status).toBe(200);
    expect(sessionResponse.body.user.id).toBe(userId);
    expect(sessionResponse.body.user.email).toBe(email);
    expect(Object.keys(sessionResponse.body.user)).not.toContain("password");
    expect(Object.keys(sessionResponse.body.user)).not.toContain("passwordHash");
    expect(Object.keys(sessionResponse.body.session)).not.toContain("token");
    expect(sessionResponse.body.session.userId).toBe(userId);
  });

  it("returns 401 with the error envelope when no protected session exists", async () => {
    const missing = await request(protectedApp).get("/protected");

    expect(missing.status).toBe(401);
    expect(missing.body.error).toMatchObject({
      code: "UNAUTHENTICATED",
      message: "Authentication required.",
      details: null,
    });
    expect(missing.body.error.requestId).toBe(missing.headers["x-request-id"]);

    const invalid = await request(protectedApp)
      .get("/protected")
      .set("Cookie", "better-auth.session_token=invalid");

    expect(invalid.status).toBe(401);
    expect(invalid.body.error.code).toBe("UNAUTHENTICATED");
  });

  it("returns the Better Auth user id and ignores a supplied user id", async () => {
    const signIn = await request(app)
      .post("/api/auth/sign-in/email")
      .set("Origin", origin)
      .send({ email, password });

    expect(signIn.status).toBe(200);
    const authenticatedUserId = signIn.body.user.id;

    const response = await request(protectedApp)
      .get("/protected")
      .set("Cookie", cookieHeader(setCookies(signIn)))
      .query({ userId: "fake-user-id" });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ data: { userId: authenticatedUserId } });
    expect(response.body.data.userId).not.toBe("fake-user-id");
  });

  it("does not convert an unexpected session lookup failure into 401", async () => {
    const getSession = vi
      .spyOn(auth.api, "getSession")
      .mockRejectedValueOnce(new Error("simulated session lookup failure"));

    try {
      const response = await request(protectedApp).get("/protected");

      expect(response.status).toBe(500);
      expect(response.body.error).toMatchObject({
        code: "INTERNAL_ERROR",
        message: "Something went wrong.",
        details: null,
      });
    } finally {
      getSession.mockRestore();
    }
  });

  it("keeps the token available to server-side auth API calls", async () => {
    const result = await auth.api.signInEmail({ body: { email, password } });
    expect(typeof result.token).toBe("string");
    expect(result.user.email).toBe(email);
  });

  it("preserves callback redirect fields while stripping the token", async () => {
    const callbackURL = "/dashboard";
    const response = await request(app)
      .post("/api/auth/sign-in/email")
      .set("Origin", origin)
      .send({ email, password, callbackURL });

    expect(response.status).toBe(200);
    expect(response.body.redirect).toBe(true);
    expect(response.body.url).toBe(callbackURL);
    expect(response.headers.location).toBe(callbackURL);
    expect(Object.keys(response.body)).not.toContain("token");
  });

  it("accepts an absolute callback URL without tripping Varlock leak detection", async () => {
    // BETTER_AUTH_URL is a public origin, so an absolute callback containing it
    // must not be treated as a leaked secret. A 500 here would indicate the
    // Varlock response scanner still rejects the response.
    const callbackURL = `${origin}/dashboard`;
    const agent = request.agent(app);
    const response = await agent
      .post("/api/auth/sign-in/email")
      .set("Origin", origin)
      .send({ email, password, callbackURL });

    expect(response.status).toBe(200);
    expect(response.body.redirect).toBe(true);
    expect(response.body.url).toBe(callbackURL);
    expect(response.headers.location).toBe(callbackURL);
    expect(Object.keys(response.body)).not.toContain("token");

    const cookies = setCookies(response);
    const sessionCookie = cookies.find((cookie) => cookieName(cookie).endsWith("session_token"));
    expect(sessionCookie).toBeDefined();
    const attributes = cookieAttributes(sessionCookie!);
    expect(attributes).toContain("httponly");
    expect(attributes).toContain("samesite=lax");
    expect(attributes).toContain("path=/");
    expect(attributes).not.toContain("secure");
    expect(attributes).not.toContain("domain=");

    const sessionResponse = await agent.get("/api/auth/get-session").set("Origin", origin);
    expect(sessionResponse.status).toBe(200);
    expect(sessionResponse.body.session.userId).toBe(userId);
  });

  it("rejects an incorrect password", async () => {
    const response = await request(app)
      .post("/api/auth/sign-in/email")
      .set("Origin", origin)
      .send({ email, password: "Wrong-Password-123!" });

    expect(response.status).toBe(401);
    expect(response.body.code).toBe("INVALID_EMAIL_OR_PASSWORD");
  });

  it("rejects missing credentials and malformed JSON", async () => {
    const missing = await request(app)
      .post("/api/auth/sign-in/email")
      .set("Origin", origin)
      .send({});

    expect(missing.status).toBe(400);

    const malformed = await request(app)
      .post("/api/auth/sign-in/email")
      .set("Origin", origin)
      .set("Content-Type", "application/json")
      .send('{"email":');

    expect(malformed.status).toBe(400);
  });

  it("returns null for a missing or invalid session cookie", async () => {
    const missing = await request(app).get("/api/auth/get-session").set("Origin", origin);
    expect(missing.status).toBe(200);
    expect(missing.body).toBeNull();

    const invalid = await request(app)
      .get("/api/auth/get-session")
      .set("Origin", origin)
      .set("Cookie", "better-auth.session_token=invalid");

    expect(invalid.status).toBe(200);
    expect(invalid.body).toBeNull();
  });

  it("logs out, deletes the session, clears the cookie, and rejects the old cookie", async () => {
    const agent = request.agent(app);
    const signIn = await agent
      .post("/api/auth/sign-in/email")
      .set("Origin", origin)
      .send({ email, password });
    expect(signIn.status).toBe(200);

    const signInCookies = setCookies(signIn);
    const oldCookie = cookieHeader(signInCookies);
    expect(oldCookie.length).toBeGreaterThan(0);

    const sessionsBeforeLogout = await db.session.count({ where: { userId } });
    const logout = await agent.post("/api/auth/sign-out").set("Origin", origin).send({});

    expect(logout.status).toBe(200);
    expect(logout.body.success).toBe(true);
    expect(await db.session.count({ where: { userId } })).toBe(sessionsBeforeLogout - 1);

    const clearedCookies = setCookies(logout);
    const clearedSessionCookie = clearedCookies.find((cookie) =>
      cookieName(cookie).endsWith("session_token"),
    );
    expect(clearedSessionCookie).toBeDefined();
    const clearedAttributes = cookieAttributes(clearedSessionCookie!);
    expect(
      clearedAttributes.includes("max-age=0") ||
        clearedAttributes.includes("expires=thu, 01 jan 1970"),
    ).toBe(true);

    const reused = await request(app)
      .get("/api/auth/get-session")
      .set("Origin", origin)
      .set("Cookie", oldCookie);

    expect(reused.status).toBe(200);
    expect(reused.body).toBeNull();
  });

  it("does not authenticate an expired session", async () => {
    const agent = request.agent(app);
    const signIn = await agent
      .post("/api/auth/sign-in/email")
      .set("Origin", origin)
      .send({ email, password });
    expect(signIn.status).toBe(200);

    const session = await db.session.findFirst({
      where: { userId },
      orderBy: { createdAt: "desc" },
    });
    expect(session).not.toBeNull();

    await db.session.update({
      where: { id: session!.id },
      data: { expiresAt: new Date(Date.now() - 1_000) },
    });

    const protectedResponse = await request(protectedApp)
      .get("/protected")
      .set("Cookie", cookieHeader(setCookies(signIn)));
    expect(protectedResponse.status).toBe(401);
    expect(protectedResponse.body.error.code).toBe("UNAUTHENTICATED");

    const response = await agent.get("/api/auth/get-session").set("Origin", origin);
    expect(response.status).toBe(200);
    expect(response.body).toBeNull();
  });

  it("permits CORS credentials for the web origin", async () => {
    // Better Auth skips Origin enforcement when NODE_ENV=test; cookie-bearing
    // Origin rejection is verified against the host development server.
    const preflight = await request(app)
      .options("/api/auth/get-session")
      .set("Origin", origin)
      .set("Access-Control-Request-Method", "GET");

    expect(preflight.headers["access-control-allow-origin"]).toBe(origin);
    expect(preflight.headers["access-control-allow-credentials"]).toBe("true");
  });
});
