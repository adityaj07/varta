import { createDocument } from "zod-openapi";

import { workspaceOpenApiPaths } from "../modules/workspaces/workspaces.openapi";

export const openApiDocument = createDocument({
  openapi: "3.1.0",
  info: {
    title: "Varta API",
    version: "1.0.0",
    description: "Versioned application API for Varta.",
  },
  servers: [{ url: "/", description: "Current Varta origin" }],
  tags: [{ name: "Workspaces", description: "Workspace tenancy and membership" }],
  security: [{ cookieAuth: [] }],
  components: {
    securitySchemes: {
      cookieAuth: {
        type: "apiKey",
        in: "cookie",
        name: "better-auth.session_token",
        description:
          "Better Auth session cookie. HTTPS deployments may use the __Secure- prefix.",
      },
    },
  },
  paths: workspaceOpenApiPaths,
});
