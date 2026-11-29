import { Prisma, WorkspaceRole } from "@varta/db";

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

export function isWorkspaceSlugConflict(error: unknown): boolean {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2002") {
    return false;
  }

  const meta = error.meta as
    | {
        target?: string | string[];
        constraint?: string | string[];
        driverAdapterError?: { cause?: { constraint?: { index?: string } } };
      }
    | undefined;

  // Prisma 7 with the pg adapter exposes PostgreSQL constraint details under
  // driverAdapterError rather than the legacy target field.
  const values = [meta?.target, meta?.constraint, meta?.driverAdapterError?.cause?.constraint?.index]
    .flatMap((value) => (Array.isArray(value) ? value : [value]))
    .filter((value): value is string => typeof value === "string");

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
