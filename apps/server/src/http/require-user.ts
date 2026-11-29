import { fromNodeHeaders } from "better-auth/node";
import type { Request } from "express";

import { AppError } from "../lib/errors";
import { auth } from "../services";

export async function requireUser(req: Request) {
  const session = await auth.api.getSession({
    headers: fromNodeHeaders(req.headers),
  });

  if (!session) {
    throw new AppError("UNAUTHENTICATED");
  }

  return session.user;
}
