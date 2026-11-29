import { fromNodeHeaders } from "better-auth/node";
import type { NextFunction, Request, Response } from "express";

import { AppError } from "../../lib/errors";
import { auth } from "../../services";
import type { AuthContext } from "../../types/auth";

/**
 * Validates the Better Auth session and attaches only the authenticated user
 * identity to the request. Authorization remains the caller's responsibility.
 */
export async function requireAuth(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const session = await auth.api.getSession({
      headers: fromNodeHeaders(req.headers),
    });

    if (!session) {
      next(new AppError("UNAUTHENTICATED"));
      return;
    }

    req.auth = { userId: session.user.id };
    next();
  } catch (error) {
    next(error);
  }
}

/**
 * Reads the identity attached by `requireAuth`. The runtime check also keeps
 * handlers safe if a route accidentally omits the middleware.
 */
export function getAuth(req: Request): AuthContext {
  if (!req.auth) {
    throw new AppError("UNAUTHENTICATED");
  }
  return req.auth;
}
