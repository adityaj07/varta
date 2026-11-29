import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

import { Client } from "pg";

const ALLOWED_QUERY_PARAMS = new Set(["sslmode"]);
const ALLOWED_SSLMODES = new Set(["disable", "prefer", "require", "verify-ca", "verify-full"]);

export class TestDatabaseConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TestDatabaseConfigError";
  }
}

export type TestDatabaseTarget = {
  connectionString: string;
  hostname: string;
  databaseName: string;
  isLoopback: boolean;
};

export type ResolveTestDatabaseTargetInput = {
  rawUrl: string | undefined;
  allowRemote: string | boolean | undefined;
  allowedHost: string | undefined;
};

export type TestDatabaseIdentity = {
  database: string;
  user: string;
  serverAddress: string | null;
  serverPort: number | null;
  clientAddress: string | null;
};

export type TestDatabaseIdentityClient = {
  connect(): Promise<void>;
  identify(): Promise<TestDatabaseIdentity>;
  close(): Promise<void>;
};

type IdentityClientFactory = (target: TestDatabaseTarget) => TestDatabaseIdentityClient;

function parseBoolean(value: string | boolean | undefined, name: string): boolean {
  if (typeof value === "boolean") return value;
  if (value === undefined || value.trim() === "") return false;

  const normalized = value.trim().toLowerCase();
  if (["true", "1", "yes", "on"].includes(normalized)) return true;
  if (["false", "0", "no", "off"].includes(normalized)) return false;

  throw new TestDatabaseConfigError(`${name} must be true or false.`);
}

function normalizeHostname(rawHostname: string): string {
  let hostname = rawHostname.toLowerCase();

  if (hostname.startsWith("[") || hostname.endsWith("]")) {
    if (!hostname.startsWith("[") || !hostname.endsWith("]")) {
      throw new TestDatabaseConfigError("TEST_DATABASE_URL has an ambiguous IPv6 host.");
    }
    hostname = hostname.slice(1, -1);
    if (isIP(hostname) !== 6) {
      throw new TestDatabaseConfigError("TEST_DATABASE_URL has an invalid IPv6 host.");
    }
  }

  if (hostname.endsWith(".")) hostname = hostname.slice(0, -1);

  if (!hostname) {
    throw new TestDatabaseConfigError("TEST_DATABASE_URL must include a hostname.");
  }
  if (/[\s\x00-\x1f\x7f]/.test(hostname)) {
    throw new TestDatabaseConfigError("TEST_DATABASE_URL hostname must not contain whitespace.");
  }
  if (hostname.includes("%")) {
    throw new TestDatabaseConfigError(
      "TEST_DATABASE_URL hostname must not be percent-encoded or use a socket path.",
    );
  }
  if (hostname.includes("/") || hostname.includes("\\") || hostname.includes("@")) {
    throw new TestDatabaseConfigError("TEST_DATABASE_URL has an ambiguous hostname.");
  }
  if (hostname.includes(":") && isIP(hostname) !== 6) {
    throw new TestDatabaseConfigError("TEST_DATABASE_URL has an invalid hostname.");
  }

  if (
    isIP(hostname) === 0 &&
    (/^[0-9.]+$/.test(hostname) ||
      /^0x[0-9a-f]+$/i.test(hostname) ||
      /^[0-9]+$/.test(hostname))
  ) {
    throw new TestDatabaseConfigError(
      "TEST_DATABASE_URL host must use a canonical hostname or IP address.",
    );
  }

  return hostname;
}

function normalizeAllowedHost(rawHost: string): string {
  const value = rawHost.trim();
  if (!value) throw new TestDatabaseConfigError("TEST_DATABASE_ALLOWED_HOST must not be empty.");

  let host = value.toLowerCase();
  if (host.startsWith("[") || host.endsWith("]")) {
    if (!host.startsWith("[") || !host.endsWith("]")) {
      throw new TestDatabaseConfigError("TEST_DATABASE_ALLOWED_HOST has an ambiguous IPv6 host.");
    }
    host = host.slice(1, -1);
    if (isIP(host) !== 6) {
      throw new TestDatabaseConfigError("TEST_DATABASE_ALLOWED_HOST has an invalid IPv6 host.");
    }
  }

  if (host.endsWith(".")) host = host.slice(0, -1);
  if (!host) throw new TestDatabaseConfigError("TEST_DATABASE_ALLOWED_HOST must not be empty.");
  if (/[\s\x00-\x1f\x7f]/.test(host)) {
    throw new TestDatabaseConfigError("TEST_DATABASE_ALLOWED_HOST must not contain whitespace.");
  }
  if (
    host.includes("%") ||
    host.includes("/") ||
    host.includes("\\") ||
    host.includes("@") ||
    host.includes("://")
  ) {
    throw new TestDatabaseConfigError("TEST_DATABASE_ALLOWED_HOST has an invalid hostname.");
  }
  if (host.includes(":") && isIP(host) !== 6) {
    throw new TestDatabaseConfigError("TEST_DATABASE_ALLOWED_HOST has an invalid hostname.");
  }
  if (isIP(host) === 0 && !/^[a-z0-9._-]+$/.test(host)) {
    throw new TestDatabaseConfigError("TEST_DATABASE_ALLOWED_HOST has an invalid hostname.");
  }

  return host;
}

function normalizeIp(value: string): string {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(value);
  return (mapped?.[1] ?? value).toLowerCase();
}

function isLoopbackIp(value: string): boolean {
  const ip = normalizeIp(value);
  if (ip === "::1") return true;
  if (isIP(ip) !== 4) return false;
  return ip.split(".")[0] === "127";
}

function isLoopbackHost(hostname: string): boolean {
  if (hostname === "localhost") return true;
  return isLoopbackIp(hostname);
}

function assertSafeQuery(url: URL): void {
  if (url.hash) {
    throw new TestDatabaseConfigError("TEST_DATABASE_URL must not include a fragment.");
  }

  for (const [key, value] of url.searchParams) {
    if (!ALLOWED_QUERY_PARAMS.has(key)) {
      throw new TestDatabaseConfigError(
        `TEST_DATABASE_URL query parameter "${key}" is not allowed; only sslmode is permitted.`,
      );
    }
    if (key === "sslmode" && !ALLOWED_SSLMODES.has(value)) {
      throw new TestDatabaseConfigError(`TEST_DATABASE_URL has an invalid sslmode "${value}".`);
    }
  }
}

function parseDatabaseName(url: URL): string {
  let databaseName: string;
  try {
    databaseName = decodeURIComponent(url.pathname.replace(/^\//, ""));
  } catch {
    throw new TestDatabaseConfigError("TEST_DATABASE_URL has an invalid database name.");
  }

  if (!databaseName || databaseName.includes("/")) {
    throw new TestDatabaseConfigError("TEST_DATABASE_URL must include a database name.");
  }
  if (!/^[A-Za-z0-9_]+$/.test(databaseName)) {
    throw new TestDatabaseConfigError(
      "TEST_DATABASE_URL database name may only contain letters, digits, and underscores.",
    );
  }
  if (["postgres", "template0", "template1"].includes(databaseName)) {
    throw new TestDatabaseConfigError(
      `Refusing to run auth E2E tests against the system database "${databaseName}".`,
    );
  }
  if (!databaseName.endsWith("_test")) {
    throw new TestDatabaseConfigError(
      `Refusing to run auth E2E tests against "${databaseName}": the database name must end with "_test".`,
    );
  }

  return databaseName;
}

export function resolveTestDatabaseTarget(
  input: ResolveTestDatabaseTargetInput,
): TestDatabaseTarget {
  const raw = input.rawUrl?.trim();
  if (!raw) {
    throw new TestDatabaseConfigError(
      "TEST_DATABASE_URL is required. Set it in apps/server/.env, e.g. " +
        "TEST_DATABASE_URL=postgresql://localhost:5432/varta_test",
    );
  }
  if (/[\s\x00-\x1f\x7f]/.test(raw)) {
    throw new TestDatabaseConfigError(
      "TEST_DATABASE_URL must not contain whitespace or control characters.",
    );
  }
  if (raw.includes("\\")) {
    throw new TestDatabaseConfigError("TEST_DATABASE_URL must not contain backslashes.");
  }

  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new TestDatabaseConfigError("TEST_DATABASE_URL must be a valid PostgreSQL URL.");
  }

  if (url.protocol !== "postgresql:" && url.protocol !== "postgres:") {
    throw new TestDatabaseConfigError(
      "TEST_DATABASE_URL must use the postgresql:// or postgres:// protocol.",
    );
  }
  if (!url.hostname) {
    throw new TestDatabaseConfigError("TEST_DATABASE_URL must include a hostname.");
  }
  if (url.port === "0") {
    throw new TestDatabaseConfigError("TEST_DATABASE_URL must not use port 0.");
  }

  assertSafeQuery(url);

  const hostname = normalizeHostname(url.hostname);
  const databaseName = parseDatabaseName(url);
  const isLoopback = isLoopbackHost(hostname);
  const allowRemote = parseBoolean(input.allowRemote, "TEST_DATABASE_ALLOW_REMOTE");

  const allowedHost = input.allowedHost?.trim();
  if (allowedHost) {
    const normalizedAllowedHost = normalizeAllowedHost(allowedHost);
    if (normalizedAllowedHost !== hostname) {
      throw new TestDatabaseConfigError(
        "TEST_DATABASE_ALLOWED_HOST does not match the hostname in TEST_DATABASE_URL.",
      );
    }
  }

  if (!isLoopback) {
    if (!allowRemote) {
      throw new TestDatabaseConfigError(
        "Refusing to run auth E2E tests against a non-local database. " +
          "Set TEST_DATABASE_ALLOW_REMOTE=true only for a dedicated test database.",
      );
    }
    if (!allowedHost) {
      throw new TestDatabaseConfigError(
        "TEST_DATABASE_ALLOWED_HOST is required when TEST_DATABASE_ALLOW_REMOTE=true.",
      );
    }
  }

  return {
    connectionString: url.toString(),
    hostname,
    databaseName,
    isLoopback,
  };
}

async function resolveExpectedHostAddresses(hostname: string): Promise<Set<string>> {
  if (isIP(hostname) !== 0) return new Set([normalizeIp(hostname)]);

  let addresses: Array<{ address: string; family: number }>;
  try {
    addresses = await lookup(hostname, { all: true, verbatim: true });
  } catch {
    throw new TestDatabaseConfigError(
      `Could not resolve TEST_DATABASE_ALLOWED_HOST "${hostname}".`,
    );
  }

  if (addresses.length === 0) {
    throw new TestDatabaseConfigError(
      `Could not resolve TEST_DATABASE_ALLOWED_HOST "${hostname}".`,
    );
  }
  return new Set(addresses.map((address) => normalizeIp(address.address)));
}

function createPgIdentityClient(target: TestDatabaseTarget): TestDatabaseIdentityClient {
  const client = new Client({
    connectionString: target.connectionString,
    application_name: "varta-auth-e2e-preflight",
  });

  return {
    async connect() {
      await client.connect();
    },
    async identify() {
      const result = await client.query<{
        db: string;
        usr: string;
        addr: string | null;
        port: number | null;
      }>(
        "SELECT current_database() AS db, current_user AS usr, " +
          "inet_server_addr()::text AS addr, inet_server_port() AS port",
      );
      const row = result.rows[0];
      if (!row) {
        throw new TestDatabaseConfigError("Auth E2E preflight query returned no rows.");
      }

      const connection = (
        client as unknown as { connection?: { stream?: { remoteAddress?: string } } }
      ).connection;

      return {
        database: row.db,
        user: row.usr,
        serverAddress: row.addr,
        serverPort: row.port,
        clientAddress: connection?.stream?.remoteAddress ?? null,
      };
    },
    async close() {
      await client.end();
    },
  };
}

export async function verifyTestDatabaseIdentity(
  target: TestDatabaseTarget,
  createClient: IdentityClientFactory = createPgIdentityClient,
): Promise<void> {
  const client = createClient(target);

  try {
    await client.connect();

    const identity = await client.identify();

    if (identity.database !== target.databaseName) {
      throw new TestDatabaseConfigError(
        `Connected database "${identity.database}" does not match TEST_DATABASE_URL ` +
          `database "${target.databaseName}".`,
      );
    }

    if (!identity.clientAddress) {
      throw new TestDatabaseConfigError(
        "Could not verify the connected PostgreSQL endpoint address.",
      );
    }

    if (target.isLoopback) {
      if (!isLoopbackIp(identity.clientAddress)) {
        throw new TestDatabaseConfigError(
          `Auth E2E tests require a local database, but connected to ` +
            `"${identity.clientAddress}".`,
        );
      }
      return;
    }

    const expected = await resolveExpectedHostAddresses(target.hostname);
    if (!expected.has(normalizeIp(identity.clientAddress))) {
      throw new TestDatabaseConfigError(
        `Connected PostgreSQL endpoint "${identity.clientAddress}" does not match ` +
          `TEST_DATABASE_ALLOWED_HOST "${target.hostname}".`,
      );
    }
  } catch (error) {
    if (error instanceof TestDatabaseConfigError) throw error;
    throw new TestDatabaseConfigError(
      error instanceof Error
        ? `Auth E2E database preflight failed: ${error.message}`
        : "Auth E2E database preflight failed.",
    );
  } finally {
    await client.close().catch(() => {});
  }
}
