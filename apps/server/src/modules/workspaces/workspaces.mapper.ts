import type { WorkspaceSummary } from "@varta/contracts";
import type { WorkspaceRole } from "@varta/db";

export type WorkspaceRecord = {
  id: string;
  name: string;
  slug: string;
  logoKey: string | null;
  createdAt: Date;
  updatedAt: Date;
};

export type WorkspaceAccess = {
  workspace: WorkspaceRecord;
  role: WorkspaceRole;
};

export function toWorkspaceAccess(
  workspace: WorkspaceRecord,
  role: WorkspaceRole,
): WorkspaceAccess {
  return { workspace, role };
}

export function toWorkspaceDto(
  workspace: WorkspaceRecord,
  role: WorkspaceRole,
): WorkspaceSummary {
  return {
    id: workspace.id,
    name: workspace.name,
    slug: workspace.slug,
    logoKey: workspace.logoKey,
    role,
    createdAt: workspace.createdAt.toISOString(),
    updatedAt: workspace.updatedAt.toISOString(),
  };
}
