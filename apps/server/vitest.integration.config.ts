import { defineConfig } from "vitest/config";

// Used only by `bun run test:integration` after test database validation and
// migration deployment. The default config excludes these database-backed suites.
export default defineConfig({
  test: {
    include: ["tests/*.e2e.test.ts"],
  },
});
