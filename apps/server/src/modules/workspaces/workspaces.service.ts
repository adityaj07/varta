import { randomUUID } from "node:crypto";

import { AppError } from "../../lib/errors";
import { db } from "../../services";
import {
  createOwnerMembership,
  createWorkspace as createWorkspaceRecord,
  isWorkspaceSlugConflict,
} from "./workspaces.repository";
import { slugifyWorkspaceName, workspaceSlugCandidate } from "./workspaces.slug";

const MAX_SLUG_ATTEMPTS = 20;

export type CreateWorkspaceInput = {
  userId: string;
  name: string;
};

export type WorkspaceSummary = {
  id: string;
  name: string;
  slug: string;
  logoKey: string | null;
  createdAt: Date;
  updatedAt: Date;
};

function toWorkspaceSummary(workspace: {
  id: string;
  name: string;
  slug: string;
  logoKey: string | null;
  createdAt: Date;
  updatedAt: Date;
}): WorkspaceSummary {
  return {
    id: workspace.id,
    name: workspace.name,
    slug: workspace.slug,
    logoKey: workspace.logoKey,
    createdAt: workspace.createdAt,
    updatedAt: workspace.updatedAt,
  };
}

export async function createWorkspace(
  input: CreateWorkspaceInput,
): Promise<WorkspaceSummary> {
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

        return toWorkspaceSummary(workspace);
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
