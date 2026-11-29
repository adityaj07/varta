import type { Database } from "@varta/db";
import { betterAuth } from "better-auth";
import { createAuthMiddleware } from "better-auth/api";
import { prismaAdapter } from "better-auth/adapters/prisma";

export type AuthConfig = {
  NODE_ENV: "development" | "production" | "test";
  BETTER_AUTH_URL: string;
  BETTER_AUTH_SECRET: string;
  CORS_ORIGIN: string;
};

export function createAuth(
  env: AuthConfig,
  database: Database,
  desktopOrigins: readonly string[] = [],
) {
  return betterAuth({
    database: prismaAdapter(database, {
      provider: "postgresql",
    }),
    trustedOrigins: [env.CORS_ORIGIN, ...desktopOrigins],
    emailAndPassword: { enabled: true },
    secret: env.BETTER_AUTH_SECRET,
    baseURL: env.BETTER_AUTH_URL,
    advanced: {
      defaultCookieAttributes: {
        sameSite: "lax",
        secure: env.NODE_ENV === "production",
        httpOnly: true,
      },
    },
    hooks: {
      after: createAuthMiddleware(async (ctx) => {
        // Keep the token available to server-side auth.api calls, but not to
        // browser-facing JSON responses. Cookies remain the browser transport.
        if (!ctx.request) return;

        const returned = ctx.context.returned;
        if (!returned || typeof returned !== "object") return;

        if (ctx.path === "/sign-up/email" || ctx.path === "/sign-in/email") {
          const response = returned as Record<string, unknown>;
          if ("token" in response) delete response.token;
          return;
        }

        if (ctx.path === "/get-session") {
          const response = returned as Record<string, unknown>;
          const session = response.session;
          if (session && typeof session === "object" && "token" in session) {
            delete (session as Record<string, unknown>).token;
          }
        }
      }),
    },
    plugins: [],
  });
}

export type Session = ReturnType<typeof createAuth>["$Infer"]["Session"];
