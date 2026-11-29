import { z } from "zod";

export const workspaceRoleSchema = z
  .enum(["OWNER", "ADMIN", "MEMBER"])
  .meta({ id: "WorkspaceRole" });

export const workspaceSummarySchema = z
  .object({
    id: z.uuid(),
    name: z.string(),
    slug: z.string(),
    logoKey: z.string().nullable(),
    role: workspaceRoleSchema,
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
  })
  .meta({ id: "Workspace" });

export const createWorkspaceRequestSchema = z
  .object({
    name: z.string().trim().min(1).max(100),
  })
  .strict()
  .meta({ id: "CreateWorkspaceRequest" });

export const workspaceParamsSchema = z
  .object({
    workspaceId: z.uuid(),
  })
  .meta({ id: "WorkspaceParams" });

export const workspaceResponseSchema = z
  .object({
    data: workspaceSummarySchema,
  })
  .meta({ id: "WorkspaceResponse" });

export const workspaceListResponseSchema = z
  .object({
    data: z.object({
      items: z.array(workspaceSummarySchema),
    }),
  })
  .meta({ id: "WorkspaceListResponse" });

export type WorkspaceRole = z.infer<typeof workspaceRoleSchema>;
export type WorkspaceSummary = z.infer<typeof workspaceSummarySchema>;
export type CreateWorkspaceRequest = z.infer<typeof createWorkspaceRequestSchema>;
export type WorkspaceParams = z.infer<typeof workspaceParamsSchema>;
export type WorkspaceResponse = z.infer<typeof workspaceResponseSchema>;
export type WorkspaceListResponse = z.infer<typeof workspaceListResponseSchema>;
