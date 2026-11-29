import { defineConfig } from "vitest/config";

// Used only by `bun run test:auth`, after TEST_DATABASE_URL validation and
// Prisma migration deployment. The default config excludes this suite.
export default defineConfig({
  test: {
    include: ["tests/auth.e2e.test.ts"],
  },
});
