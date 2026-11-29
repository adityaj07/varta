import { Prisma, WorkspaceRole } from "@varta/db";

import { db } from "../../services";

export type CreateWorkspaceRecord = {
  id: string;
  name: string;
  slug: string;
  logoKey?: string | null;
};

export type CreateOwnerMembershipRecord = {
  id: string;
  workspaceId: string;
  userId: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function stringValues(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) {
    return value.filter((item): item is string => typeof item === "string");
  }
  return [];
}

function driverConstraint(meta: unknown): string[] {
  // Prisma 7 with the pg adapter exposes the PostgreSQL constraint name here.
  if (!isRecord(meta) || !isRecord(meta.driverAdapterError)) return [];
  const cause = meta.driverAdapterError.cause;
  if (!isRecord(cause) || !isRecord(cause.constraint)) return [];
  return stringValues(cause.constraint.index);
}

export function isWorkspaceSlugConflict(error: unknown): boolean {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2002") {
    return false;
  }

  const meta: unknown = error.meta;
  const values = [
    ...(isRecord(meta) ? [...stringValues(meta.target), ...stringValues(meta.constraint)] : []),
    ...driverConstraint(meta),
  ];

  return values.some(
    (value) => value === "slug" || value === "workspace_slug_key" || value.endsWith(".slug"),
  );
}

export function createWorkspace(
  tx: Prisma.TransactionClient,
  data: CreateWorkspaceRecord,
) {
  return tx.workspace.create({ data });
}

export function createOwnerMembership(
  tx: Prisma.TransactionClient,
  data: CreateOwnerMembershipRecord,
) {
  return tx.workspaceMembership.create({
    data: { ...data, role: WorkspaceRole.OWNER },
  });
}

export function listForUser(userId: string) {
  return db.workspaceMembership.findMany({
    where: { userId },
    include: { workspace: true },
    orderBy: { createdAt: "asc" },
  });
}

export function findForUser(workspaceId: string, userId: string) {
  return db.workspaceMembership.findUnique({
    where: {
      workspaceId_userId: { workspaceId, userId },
    },
    include: { workspace: true },
  });
}
