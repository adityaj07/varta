import request from "supertest";
import { describe, expect, it } from "vitest";

import { validate } from "@scalar/openapi-parser";

import { createApp } from "../src/app";

const app = createApp();

function collectRefs(value: unknown, refs = new Set<string>()): Set<string> {
  if (Array.isArray(value)) {
    for (const item of value) collectRefs(item, refs);
    return refs;
  }

  if (value && typeof value === "object") {
    for (const [key, child] of Object.entries(value)) {
      if (key === "$ref" && typeof child === "string") refs.add(child);
      else collectRefs(child, refs);
    }
  }

  return refs;
}

describe("OpenAPI documentation", () => {
  it("serves a valid OpenAPI 3.1 document with workspace endpoints", async () => {
    const response = await request(app).get("/api-docs/openapi.json");

    expect(response.status).toBe(200);
    expect(response.body.openapi).toBe("3.1.0");
    expect(response.body.info.title).toBe("Varta API");

    const validation = await validate(response.body);
    expect(validation.valid).toBe(true);
    expect(validation.errors).toEqual([]);
    expect(response.body.components.securitySchemes.cookieAuth).toMatchObject({
      type: "apiKey",
      in: "cookie",
    });

    expect(response.body.paths["/api/v1/workspaces"].get.operationId).toBe(
      "listWorkspaces",
    );
    expect(response.body.paths["/api/v1/workspaces"].post.operationId).toBe(
      "createWorkspace",
    );
    expect(
      response.body.paths["/api/v1/workspaces/{workspaceId}"].get.operationId,
    ).toBe("getWorkspace");

    expect(response.body.security).toEqual([{ cookieAuth: [] }]);
    expect(
      response.body.paths["/api/v1/workspaces"].post.requestBody.content[
        "application/json"
      ].schema,
    ).toBeDefined();
    expect(
      response.body.paths["/api/v1/workspaces/{workspaceId}"].get.parameters,
    ).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ in: "path", name: "workspaceId" }),
      ]),
    );

    const schemas = response.body.components.schemas as Record<string, unknown>;
    for (const name of [
      "ApiError",
      "Workspace",
      "WorkspaceListResponse",
      "WorkspaceResponse",
      "CreateWorkspaceRequest",
    ]) {
      expect(schemas).toHaveProperty(name);
    }

    for (const ref of collectRefs(response.body)) {
      if (!ref.startsWith("#/components/schemas/")) continue;
      const schemaName = ref.slice("#/components/schemas/".length);
      expect(schemas).toHaveProperty(schemaName);
    }
  });

  it("serves Scalar with a documentation-specific CSP", async () => {
    const response = await request(app).get("/api-docs");

    expect(response.status).toBe(200);
    expect(response.type).toBe("text/html");
    expect(response.text).toContain("Varta API Reference");
    expect(response.text).toContain("/api-docs/openapi.json");
    expect(response.headers["content-security-policy"]).toContain(
      "https://cdn.jsdelivr.net",
    );
  });
});
