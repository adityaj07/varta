import { defineConfig } from "vitest/config";

// Database-backed E2E tests need the dedicated test PostgreSQL database and
// run through `bun run test:integration`. They are excluded here so the default suite
// never connects to the test database or runs migrations.
export default defineConfig({
  test: {
    exclude: ["**/node_modules/**", "**/dist/**", "tests/*.e2e.test.ts"],
  },
});
