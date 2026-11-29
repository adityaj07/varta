import { randomUUID } from "node:crypto";

import {
  apiErrorSchema,
  workspaceListResponseSchema,
  workspaceResponseSchema,
} from "@varta/contracts";
import { WorkspaceRole } from "@varta/db";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createApp } from "../src/app";
import { db } from "../src/services";
import { assertIntegrationDatabase } from "./support/test-database";

const app = createApp();
const origin = "http://localhost:3001";
const prefix = `wapi-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const password = "Varta-E2E-Password-123!";

async function signUp(label: string) {
  const agent = request.agent(app);
  const email = `${prefix}-${label}@example.com`;
  const response = await agent
    .post("/api/auth/sign-up/email")
    .set("Origin", origin)
    .send({ name: `Workspace API ${label}`, email, password });

  expect(response.status).toBe(200);
  expect(response.body.user.id).toBeTruthy();

  return {
    agent,
    userId: response.body.user.id as string,
    email,
  };
}

async function cleanup() {
  await db.workspace.deleteMany({
    where: { slug: { startsWith: prefix } },
  });
  await db.user.deleteMany({
    where: { email: { startsWith: prefix } },
  });
}

describe("Workspace API", () => {
  beforeAll(async () => {
    await assertIntegrationDatabase();
    await cleanup();
  });

  afterAll(async () => {
    await cleanup();
  });

  it("rejects unauthenticated workspace requests", async () => {
    const create = await request(app)
      .post("/api/v1/workspaces")
      .send({ name: `${prefix} Unauthenticated` });
    expect(create.status).toBe(401);
    expect(apiErrorSchema.parse(create.body).error.code).toBe("UNAUTHENTICATED");

    const list = await request(app).get("/api/v1/workspaces");
    expect(list.status).toBe(401);

    const details = await request(app).get(
      `/api/v1/workspaces/${randomUUID()}`,
    );
    expect(details.status).toBe(401);
  });

  it("creates a workspace owned by the authenticated user", async () => {
    const owner = await signUp("owner");
    const name = `${prefix} Studio`;

    const response = await owner.agent
      .post("/api/v1/workspaces")
      .send({ name });

    expect(response.status).toBe(201);
    const body = workspaceResponseSchema.parse(response.body);
    expect(body.data.name).toBe(name);
    expect(body.data.role).toBe(WorkspaceRole.OWNER);

    const workspace = await db.workspace.findUnique({
      where: { id: body.data.id },
    });
    expect(workspace?.slug).toBe(body.data.slug);

    const membership = await db.workspaceMembership.findUnique({
      where: {
        workspaceId_userId: {
          workspaceId: body.data.id,
          userId: owner.userId,
        },
      },
    });
    expect(membership?.role).toBe(WorkspaceRole.OWNER);
  });

  it("rejects invalid input and client-supplied owner IDs", async () => {
    const owner = await signUp("invalid-input");
    const other = await signUp("injected-owner");

    const emptyName = await owner.agent
      .post("/api/v1/workspaces")
      .send({ name: "   " });
    expect(emptyName.status).toBe(400);
    expect(apiErrorSchema.parse(emptyName.body).error.code).toBe("VALIDATION_ERROR");

    const injectedOwner = await owner.agent
      .post("/api/v1/workspaces")
      .send({ name: `${prefix} Injected`, userId: other.userId });
    expect(injectedOwner.status).toBe(400);
    expect(
      await db.workspace.findUnique({
        where: { slug: `${prefix}-injected` },
      }),
    ).toBeNull();

    const malformed = await owner.agent
      .post("/api/v1/workspaces")
      .set("Content-Type", "application/json")
      .send('{"name":');
    expect(malformed.status).toBe(400);
    expect(apiErrorSchema.parse(malformed.body).error.code).toBe("VALIDATION_ERROR");
  });

  it("lists only the authenticated user's workspaces with roles", async () => {
    const first = await signUp("list-first");
    const second = await signUp("list-second");

    await first.agent.post("/api/v1/workspaces").send({ name: `${prefix} First` });
    await second.agent.post("/api/v1/workspaces").send({ name: `${prefix} Second` });

    const response = await first.agent.get("/api/v1/workspaces");
    expect(response.status).toBe(200);

    const body = workspaceListResponseSchema.parse(response.body);
    expect(body.data.items).toHaveLength(1);
    expect(body.data.items[0]?.name).toBe(`${prefix} First`);
    expect(body.data.items[0]?.role).toBe(WorkspaceRole.OWNER);
  });

  it("returns an empty list for a user without workspaces", async () => {
    const user = await signUp("empty-list");
    const response = await user.agent.get("/api/v1/workspaces");

    expect(response.status).toBe(200);
    const body = workspaceListResponseSchema.parse(response.body);
    expect(body.data.items).toEqual([]);
  });

  it("returns workspace details to members and hides them from non-members", async () => {
    const owner = await signUp("details-owner");
    const member = await signUp("details-member");
    const outsider = await signUp("details-outsider");

    const created = await owner.agent
      .post("/api/v1/workspaces")
      .send({ name: `${prefix} Details` });
    const workspaceId = created.body.data.id as string;

    await db.workspaceMembership.create({
      data: {
        id: randomUUID(),
        workspaceId,
        userId: member.userId,
        role: WorkspaceRole.MEMBER,
      },
    });

    const memberResponse = await member.agent.get(
      `/api/v1/workspaces/${workspaceId}`,
    );
    expect(memberResponse.status).toBe(200);
    const memberBody = workspaceResponseSchema.parse(memberResponse.body);
    expect(memberBody.data.id).toBe(workspaceId);
    expect(memberBody.data.role).toBe(WorkspaceRole.MEMBER);

    const outsiderResponse = await outsider.agent.get(
      `/api/v1/workspaces/${workspaceId}`,
    );
    expect(outsiderResponse.status).toBe(404);
    expect(apiErrorSchema.parse(outsiderResponse.body).error.code).toBe(
      "WORKSPACE_NOT_FOUND",
    );
  });

  it("returns 404 for an unknown workspace and 400 for an invalid ID", async () => {
    const user = await signUp("unknown-workspace");

    const unknown = await user.agent.get(`/api/v1/workspaces/${randomUUID()}`);
    expect(unknown.status).toBe(404);
    expect(apiErrorSchema.parse(unknown.body).error.code).toBe(
      "WORKSPACE_NOT_FOUND",
    );

    const invalid = await user.agent.get("/api/v1/workspaces/not-a-uuid");
    expect(invalid.status).toBe(400);
    expect(apiErrorSchema.parse(invalid.body).error.code).toBe("VALIDATION_ERROR");
  });

  it("allows OWNER, ADMIN, and MEMBER members to read workspace details", async () => {
    const owner = await signUp("roles-owner");
    const admin = await signUp("roles-admin");
    const member = await signUp("roles-member");

    const created = await owner.agent
      .post("/api/v1/workspaces")
      .send({ name: `${prefix} Roles` });
    const workspaceId = created.body.data.id as string;

    await db.workspaceMembership.createMany({
      data: [
        {
          id: randomUUID(),
          workspaceId,
          userId: admin.userId,
          role: WorkspaceRole.ADMIN,
        },
        {
          id: randomUUID(),
          workspaceId,
          userId: member.userId,
          role: WorkspaceRole.MEMBER,
        },
      ],
    });

    for (const [user, expectedRole] of [
      [owner, WorkspaceRole.OWNER],
      [admin, WorkspaceRole.ADMIN],
      [member, WorkspaceRole.MEMBER],
    ] as const) {
      const response = await user.agent.get(`/api/v1/workspaces/${workspaceId}`);
      expect(response.status).toBe(200);
      expect(workspaceResponseSchema.parse(response.body).data.role).toBe(
        expectedRole,
      );
    }
  });
});
