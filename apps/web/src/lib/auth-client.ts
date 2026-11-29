import { createAuthClient } from "better-auth/react";

import { ENV } from "../env";

const serverUrl = ENV.VITE_SERVER_URL.endsWith("/")
  ? ENV.VITE_SERVER_URL.slice(0, -1)
  : ENV.VITE_SERVER_URL;

export const authClient = createAuthClient({
  baseURL: new URL("/api/auth", serverUrl).toString(),
});
