import {
  apiErrorSchema,
  createWorkspaceRequestSchema,
  workspaceListResponseSchema,
  workspaceParamsSchema,
  workspaceResponseSchema,
} from "@varta/contracts";

const authError = {
  description: "Authentication required",
  content: { "application/json": { schema: apiErrorSchema } },
};

const validationError = {
  description: "Invalid request",
  content: { "application/json": { schema: apiErrorSchema } },
};

const notFoundError = {
  description: "Workspace not found",
  content: { "application/json": { schema: apiErrorSchema } },
};

const internalError = {
  description: "Unexpected server error",
  content: { "application/json": { schema: apiErrorSchema } },
};

const rateLimitedError = {
  description: "Rate limited",
  content: { "application/json": { schema: apiErrorSchema } },
};

export const workspaceOpenApiPaths = {
  "/api/v1/workspaces": {
    get: {
      tags: ["Workspaces"],
      operationId: "listWorkspaces",
      summary: "List workspaces for the authenticated user",
      responses: {
        "200": {
          description: "Workspaces visible to the authenticated user",
          content: { "application/json": { schema: workspaceListResponseSchema } },
        },
        "401": authError,
        "429": rateLimitedError,
        "500": internalError,
      },
    },
    post: {
      tags: ["Workspaces"],
      operationId: "createWorkspace",
      summary: "Create a workspace owned by the authenticated user",
      requestBody: {
        required: true,
        content: {
          "application/json": { schema: createWorkspaceRequestSchema },
        },
      },
      responses: {
        "201": {
          description: "Created workspace",
          content: { "application/json": { schema: workspaceResponseSchema } },
        },
        "400": validationError,
        "401": authError,
        "409": {
          description: "Workspace slug conflict",
          content: { "application/json": { schema: apiErrorSchema } },
        },
        "429": rateLimitedError,
        "500": internalError,
      },
    },
  },
  "/api/v1/workspaces/{workspaceId}": {
    get: {
      tags: ["Workspaces"],
      operationId: "getWorkspace",
      summary: "Get a workspace visible to the authenticated user",
      requestParams: {
        path: workspaceParamsSchema,
      },
      responses: {
        "200": {
          description: "Workspace details",
          content: { "application/json": { schema: workspaceResponseSchema } },
        },
        "400": validationError,
        "401": authError,
        "404": notFoundError,
        "429": rateLimitedError,
        "500": internalError,
      },
    },
  },
};
