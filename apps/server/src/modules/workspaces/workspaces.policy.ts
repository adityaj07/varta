import type { NextFunction, Request, RequestHandler, Response } from "express";

import type { WorkspaceRole } from "@varta/db";

import { AppError } from "../../lib/errors";
import { getAuth } from "../../http/middleware/require-auth";
import { findForUser } from "./workspaces.repository";
import { toWorkspaceAccess, type WorkspaceAccess } from "./workspaces.mapper";

export async function findWorkspaceAccess(
  userId: string,
  workspaceId: string,
): Promise<WorkspaceAccess | null> {
  const membership = await findForUser(workspaceId, userId);
  if (!membership) return null;

  return toWorkspaceAccess(membership.workspace, membership.role);
}

export async function requireWorkspaceMember(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const workspaceId = req.params.workspaceId;
    if (typeof workspaceId !== "string") {
      next(new AppError("WORKSPACE_NOT_FOUND"));
      return;
    }

    const access = await findWorkspaceAccess(getAuth(req).userId, workspaceId);
    if (!access) {
      next(new AppError("WORKSPACE_NOT_FOUND"));
      return;
    }

    req.workspaceAccess = access;
    next();
  } catch (error) {
    next(error);
  }
}

export function requireWorkspaceRole(...roles: WorkspaceRole[]): RequestHandler {
  return (req, _res, next) => {
    const access = req.workspaceAccess;
    if (!access) {
      next(new AppError("WORKSPACE_NOT_FOUND"));
      return;
    }

    if (!roles.includes(access.role)) {
      next(new AppError("FORBIDDEN"));
      return;
    }

    next();
  };
}

export function getWorkspaceAccess(req: Request): WorkspaceAccess {
  if (!req.workspaceAccess) {
    throw new AppError("WORKSPACE_NOT_FOUND");
  }
  return req.workspaceAccess;
}
