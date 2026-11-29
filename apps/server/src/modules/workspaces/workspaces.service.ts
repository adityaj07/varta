import { randomUUID } from "node:crypto";

import { AppError } from "../../lib/errors";
import { db } from "../../services";
import {
  createOwnerMembership,
  createWorkspace as createWorkspaceRecord,
  isWorkspaceSlugConflict,
  listForUser,
} from "./workspaces.repository";
import {
  toWorkspaceAccess,
  type WorkspaceAccess,
  type WorkspaceRecord,
} from "./workspaces.mapper";
import { slugifyWorkspaceName, workspaceSlugCandidate } from "./workspaces.slug";

const MAX_SLUG_ATTEMPTS = 20;

export type CreateWorkspaceInput = {
  userId: string;
  name: string;
};

export async function createWorkspace(
  input: CreateWorkspaceInput,
): Promise<WorkspaceRecord> {
  const name = input.name.trim();
  if (!name) {
    throw new AppError(
      "VALIDATION_ERROR",
      { name: "Name is required." },
      "Workspace name is required.",
    );
  }

  const baseSlug = slugifyWorkspaceName(name);

  for (let attempt = 1; attempt <= MAX_SLUG_ATTEMPTS; attempt += 1) {
    const slug = workspaceSlugCandidate(baseSlug, attempt);

    try {
      return await db.$transaction(async (tx) => {
        const workspace = await createWorkspaceRecord(tx, {
          id: randomUUID(),
          name,
          slug,
        });

        await createOwnerMembership(tx, {
          id: randomUUID(),
          workspaceId: workspace.id,
          userId: input.userId,
        });

        return workspace;
      });
    } catch (error) {
      if (isWorkspaceSlugConflict(error)) continue;
      throw error;
    }
  }

  throw new AppError(
    "CONFLICT",
    { slug: "Workspace slug is unavailable." },
    "Could not create a unique workspace slug.",
  );
}

export async function listWorkspaces(userId: string): Promise<WorkspaceAccess[]> {
  const memberships = await listForUser(userId);
  return memberships.map((membership) =>
    toWorkspaceAccess(membership.workspace, membership.role),
  );
}
