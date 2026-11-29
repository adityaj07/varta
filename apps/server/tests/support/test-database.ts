import { db } from "../../src/services";

function configuredDatabaseName(): string | null {
  const raw = process.env.DATABASE_URL;
  if (!raw) return null;

  try {
    return decodeURIComponent(new URL(raw).pathname.replace(/^\//, "")) || null;
  } catch {
    return null;
  }
}

export async function assertIntegrationDatabase(): Promise<string> {
  if (process.env.TEST_DATABASE_REQUIRED !== "1") {
    throw new Error(
      "Integration tests must run through the guarded `test:integration` runner.",
    );
  }

  const databaseName = configuredDatabaseName();
  if (!databaseName?.endsWith("_test")) {
    throw new Error(
      "Integration tests require DATABASE_URL to target a dedicated *_test database.",
    );
  }

  const result = await db.$queryRaw<Array<{ db: string }>>`SELECT current_database() AS db`;
  if (result[0]?.db !== databaseName) {
    throw new Error(
      `Integration tests connected to "${result[0]?.db ?? "unknown"}", expected "${databaseName}".`,
    );
  }

  return databaseName;
}
