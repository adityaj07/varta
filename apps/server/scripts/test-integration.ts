import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  resolveTestDatabaseTarget,
  TestDatabaseConfigError,
  verifyTestDatabaseIdentity,
} from "@varta/db/test-database";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const serverDir = path.resolve(scriptDir, "..");
const dbDir = path.resolve(serverDir, "../../packages/db");

// Ambient PostgreSQL variables can override missing URL fields (for example
// PGPORT, or PGHOST when the URL has no host). The validated URL must be the
// only source of connection-target configuration.
const PG_OVERRIDE_VARS = [
  "PGHOST",
  "PGPORT",
  "PGDATABASE",
  "PGUSER",
  "PGPASSWORD",
  "PGPASSFILE",
  "PGOPTIONS",
  "PGSERVICE",
  "PGSERVICEFILE",
  "PGSSLMODE",
  "PGSSLCERT",
  "PGSSLKEY",
  "PGSSLROOTCERT",
  "PGSSLNEGOTIATION",
  "PGAPPNAME",
  "PGCONNECT_TIMEOUT",
  "PGTARGETSESSIONATTRS",
  "PGREQUIRESSL",
  "PGCLIENTENCODING",
  "PGTZ",
];

function removeAmbientPostgresConfig(env: NodeJS.ProcessEnv): void {
  for (const key of PG_OVERRIDE_VARS) delete env[key];
}

function fail(message: string): never {
  console.error(`[test:integration] ${message}`);
  process.exit(1);
}

function run(
  command: string,
  args: string[],
  cwd: string,
  env: NodeJS.ProcessEnv,
  label: string,
): void {
  const result = spawnSync(command, args, { cwd, env, stdio: "inherit" });

  if (result.error) {
    fail(`${label} failed to start: ${result.error.message}`);
  }
  if (result.status !== 0) {
    fail(`${label} failed with exit code ${result.status ?? "unknown"}.`);
  }
}

let target: ReturnType<typeof resolveTestDatabaseTarget>;
try {
  target = resolveTestDatabaseTarget({
    rawUrl: process.env.TEST_DATABASE_URL,
    allowRemote: process.env.TEST_DATABASE_ALLOW_REMOTE,
    allowedHost: process.env.TEST_DATABASE_ALLOWED_HOST,
  });
} catch (error) {
  fail(
    error instanceof TestDatabaseConfigError
      ? error.message
      : "TEST_DATABASE_URL validation failed.",
  );
}

removeAmbientPostgresConfig(process.env);

console.log("[test:integration] verifying integration database identity");
try {
  await verifyTestDatabaseIdentity(target);
} catch (error) {
  fail(
    error instanceof TestDatabaseConfigError
      ? error.message
      : "Integration database preflight failed.",
  );
}

const childEnv: NodeJS.ProcessEnv = {
  ...process.env,
  DATABASE_URL: target.connectionString,
  NODE_ENV: "test",
  TEST_DATABASE_REQUIRED: "1",
};

console.log("[test:integration] deploying migrations");
run(process.execPath, ["run", "db:migrate:deploy"], dbDir, childEnv, "prisma migrate deploy");

console.log("[test:integration] running integration tests");
run(
  process.execPath,
  ["x", "vitest", "run", "--config", "vitest.integration.config.ts"],
  serverDir,
  childEnv,
  "integration tests",
);
