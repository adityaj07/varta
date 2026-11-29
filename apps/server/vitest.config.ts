import { defineConfig } from "vitest/config";

// Auth E2E tests need a dedicated PostgreSQL database and run through
// `bun run test:auth`. They are excluded here so the default suite never
// connects to the auth test database or runs migrations.
export default defineConfig({
  test: {
    exclude: ["**/node_modules/**", "**/dist/**", "tests/auth.e2e.test.ts"],
  },
});
