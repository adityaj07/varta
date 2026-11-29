import { randomUUID } from "node:crypto";

import { Prisma, WorkspaceRole } from "@varta/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createWorkspace } from "../src/modules/workspaces/workspaces.service";
import { slugifyWorkspaceName } from "../src/modules/workspaces/workspaces.slug";
import { db } from "../src/services";

const prefix = `wsp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const databaseName = (() => {
  const raw = process.env.DATABASE_URL;
  if (!raw) return null;
  try {
    return decodeURIComponent(new URL(raw).pathname.replace(/^\//, "")) || null;
  } catch {
    return null;
  }
})();

async function createUser(label: string) {
  return db.user.create({
    data: {
      id: randomUUID(),
      name: `Workspace Test ${label}`,
      email: `${prefix}-${label}@example.com`,
      emailVerified: false,
    },
  });
}

async function cleanup() {
  await db.workspace.deleteMany({
    where: { slug: { startsWith: prefix } },
  });
  await db.user.deleteMany({
    where: { email: { startsWith: prefix } },
  });
}

describe("Workspace creation", () => {
  beforeAll(async () => {
    if (process.env.AUTH_E2E_REQUIRED !== "1") {
      throw new Error(
        "Workspace integration tests must run through the guarded `test:auth` runner.",
      );
    }
    if (!databaseName?.endsWith("_test")) {
      throw new Error(
        "Workspace integration tests require DATABASE_URL to target a *_test database.",
      );
    }

    const result = await db.$queryRaw<Array<{ db: string }>>`SELECT current_database() AS db`;
    expect(result[0]?.db).toBe(databaseName);
    await cleanup();
  });

  afterAll(async () => {
    await cleanup();
  });

  it("creates the workspace and its OWNER membership", async () => {
    const owner = await createUser("owner");
    const name = `${prefix} Studio`;
    const workspace = await createWorkspace({ userId: owner.id, name });

    expect(workspace.name).toBe(name);
    expect(workspace.slug).toBe(slugifyWorkspaceName(name));
    expect(workspace.logoKey).toBeNull();

    const stored = await db.workspace.findUnique({ where: { id: workspace.id } });
    expect(stored).not.toBeNull();

    const membership = await db.workspaceMembership.findUnique({
      where: {
        workspaceId_userId: {
          workspaceId: workspace.id,
          userId: owner.id,
        },
      },
    });
    expect(membership?.role).toBe(WorkspaceRole.OWNER);
  });

  it("rolls back the workspace when owner membership creation fails", async () => {
    const name = `${prefix} Rollback`;
    const slug = slugifyWorkspaceName(name);

    await expect(
      createWorkspace({ userId: randomUUID(), name }),
    ).rejects.toBeInstanceOf(Prisma.PrismaClientKnownRequestError);

    expect(await db.workspace.findUnique({ where: { slug } })).toBeNull();
  });

  it("normalizes names into URL-friendly slugs", async () => {
    const owner = await createUser("slug");
    const name = `  ${prefix} Café & Design!!  `;
    const workspace = await createWorkspace({ userId: owner.id, name });

    expect(workspace.name).toBe(name.trim());
    expect(workspace.slug).toBe(slugifyWorkspaceName(name));
    expect(workspace.slug).toContain("cafe-design");
  });

  it("handles slug collisions deterministically", async () => {
    const owner = await createUser("collision");
    const name = `${prefix} Collision`;
    const baseSlug = slugifyWorkspaceName(name);

    const first = await createWorkspace({ userId: owner.id, name });
    const second = await createWorkspace({ userId: owner.id, name });

    expect(first.slug).toBe(baseSlug);
    expect(second.slug).toBe(`${baseSlug}-2`);
  });

  it("handles concurrent workspace creation without duplicate slugs", async () => {
    const owner = await createUser("concurrent");
    const name = `${prefix} Concurrent`;

    const workspaces = await Promise.all(
      Array.from({ length: 5 }, () => createWorkspace({ userId: owner.id, name })),
    );
    const slugs = workspaces.map((workspace) => workspace.slug);

    expect(new Set(slugs).size).toBe(slugs.length);
    expect(
      await db.workspaceMembership.count({
        where: { userId: owner.id, role: WorkspaceRole.OWNER },
      }),
    ).toBe(workspaces.length);
  });

  it("allows one user to belong to multiple workspaces", async () => {
    const owner = await createUser("multi-workspace");

    const first = await createWorkspace({
      userId: owner.id,
      name: `${prefix} First`,
    });
    const second = await createWorkspace({
      userId: owner.id,
      name: `${prefix} Second`,
    });

    expect(
      await db.workspaceMembership.count({
        where: { userId: owner.id },
      }),
    ).toBe(2);
    expect(first.id).not.toBe(second.id);
  });

  it("allows multiple users to belong to one workspace", async () => {
    const owner = await createUser("multi-user-owner");
    const member = await createUser("multi-user-member");
    const workspace = await createWorkspace({
      userId: owner.id,
      name: `${prefix} Team`,
    });

    await db.workspaceMembership.create({
      data: {
        id: randomUUID(),
        workspaceId: workspace.id,
        userId: member.id,
        role: WorkspaceRole.MEMBER,
      },
    });

    expect(
      await db.workspaceMembership.count({ where: { workspaceId: workspace.id } }),
    ).toBe(2);
  });

  it("rejects duplicate memberships at the database level", async () => {
    const owner = await createUser("duplicate-owner");
    const member = await createUser("duplicate-member");
    const workspace = await createWorkspace({
      userId: owner.id,
      name: `${prefix} Duplicate`,
    });

    await db.workspaceMembership.create({
      data: {
        id: randomUUID(),
        workspaceId: workspace.id,
        userId: member.id,
        role: WorkspaceRole.MEMBER,
      },
    });

    await expect(
      db.workspaceMembership.create({
        data: {
          id: randomUUID(),
          workspaceId: workspace.id,
          userId: member.id,
          role: WorkspaceRole.ADMIN,
        },
      }),
    ).rejects.toMatchObject({ code: "P2002" });
  });

  it("enforces at most one OWNER membership per workspace", async () => {
    const owner = await createUser("owner-unique");
    const secondOwner = await createUser("owner-unique-second");
    const workspace = await createWorkspace({
      userId: owner.id,
      name: `${prefix} Owner`,
    });

    await expect(
      db.workspaceMembership.create({
        data: {
          id: randomUUID(),
          workspaceId: workspace.id,
          userId: secondOwner.id,
          role: WorkspaceRole.OWNER,
        },
      }),
    ).rejects.toMatchObject({ code: "P2002" });
  });
});
