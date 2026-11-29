import { describe, expect, it, vi } from "vitest";

import {
  resolveTestDatabaseTarget,
  TestDatabaseConfigError,
  verifyTestDatabaseIdentity,
} from "@varta/db/test-database";
import type {
  TestDatabaseIdentity,
  TestDatabaseIdentityClient,
  TestDatabaseTarget,
} from "@varta/db/test-database";

const localUrl = "postgresql://postgres:secret@localhost:5432/varta_test";

function resolveLocal(overrides: Partial<Parameters<typeof resolveTestDatabaseTarget>[0]> = {}) {
  return resolveTestDatabaseTarget({
    rawUrl: localUrl,
    allowRemote: undefined,
    allowedHost: undefined,
    ...overrides,
  });
}

function fakeClient(identity: Partial<TestDatabaseIdentity> = {}): TestDatabaseIdentityClient {
  const close = vi.fn(async () => {});
  return {
    connect: async () => {},
    identify: async () => ({
      database: "varta_test",
      user: "postgres",
      serverAddress: "127.0.0.1",
      serverPort: 5432,
      clientAddress: "127.0.0.1",
      ...identity,
    }),
    close,
  };
}

describe("test database URL validation", () => {
  it("accepts localhost, IPv4 loopback, and IPv6 loopback", () => {
    expect(resolveLocal().hostname).toBe("localhost");
    expect(resolveLocal({ rawUrl: "postgresql://127.0.0.1/varta_test" }).hostname).toBe(
      "127.0.0.1",
    );
    expect(resolveLocal({ rawUrl: "postgresql://127.42.0.9/varta_test" }).hostname).toBe(
      "127.42.0.9",
    );
    expect(resolveLocal({ rawUrl: "postgresql://[::1]:5432/varta_test" }).hostname).toBe("::1");
  });

  it("rejects non-local hosts without remote opt-in", () => {
    expect(() => resolveLocal({ rawUrl: "postgresql://db.example.com/varta_test" })).toThrow(
      TestDatabaseConfigError,
    );
  });

  it("requires an exact host pin for remote databases", () => {
    const remoteUrl = "postgresql://db.example.com/varta_test";

    expect(() => resolveLocal({ rawUrl: remoteUrl, allowRemote: "true" })).toThrow(
      /TEST_DATABASE_ALLOWED_HOST is required/,
    );
    expect(() =>
      resolveLocal({ rawUrl: remoteUrl, allowRemote: "true", allowedHost: "postgres" }),
    ).toThrow(/does not match/);
    expect(
      resolveLocal({
        rawUrl: remoteUrl,
        allowRemote: "true",
        allowedHost: "DB.EXAMPLE.COM.",
      }).hostname,
    ).toBe("db.example.com");
  });

  it("rejects connection-target query parameters", () => {
    for (const query of [
      "?host=db.example.com",
      "?port=6543",
      "?user=other",
      "?password=other",
      "?dbname=other",
      "?database=other",
      "?schema=other",
      "?options=-c%20search_path%3Dother",
      "?unknown=value",
    ]) {
      expect(() => resolveLocal({ rawUrl: `${localUrl}${query}` })).toThrow(
        /not allowed|invalid sslmode/,
      );
    }
  });

  it("allows only the documented sslmode query parameter", () => {
    expect(
      resolveLocal({ rawUrl: `${localUrl}?sslmode=require` }).connectionString,
    ).toContain("sslmode=require");
    expect(() => resolveLocal({ rawUrl: `${localUrl}?sslmode=require&host=other` })).toThrow(
      /not allowed/,
    );
  });

  it("rejects empty, encoded, and ambiguous hosts", () => {
    for (const rawUrl of [
      "postgresql:///varta_test",
      "postgresql://%2Fvar%2Frun%2Fpostgresql/varta_test",
      "postgresql://127.1/varta_test",
      "postgresql://2130706433/varta_test",
      "postgresql://localhost.evil.com/varta_test",
    ]) {
      expect(() => resolveLocal({ rawUrl })).toThrow(TestDatabaseConfigError);
    }
  });

  it("rejects fragments, invalid protocols, and non-test database names", () => {
    expect(() => resolveLocal({ rawUrl: `${localUrl}#fragment` })).toThrow(/fragment/);
    expect(() => resolveLocal({ rawUrl: "mysql://localhost/varta_test" })).toThrow(
      /postgresql/,
    );
    expect(() => resolveLocal({ rawUrl: "postgresql://localhost/varta" })).toThrow(
      /must end with "_test"/,
    );
    expect(() => resolveLocal({ rawUrl: "postgresql://localhost/postgres" })).toThrow(
      /system database/,
    );
  });

  it("normalizes a trailing dot in localhost", () => {
    expect(resolveLocal({ rawUrl: "postgresql://localhost./varta_test" }).hostname).toBe(
      "localhost",
    );
  });
});

describe("test database identity preflight", () => {
  it("accepts a local database when the client endpoint is loopback", async () => {
    await expect(verifyTestDatabaseIdentity(resolveLocal(), () => fakeClient())).resolves.toBeUndefined();
  });

  it("rejects a local target that actually connects to a non-loopback endpoint", async () => {
    await expect(
      verifyTestDatabaseIdentity(resolveLocal(), () =>
        fakeClient({ clientAddress: "10.0.0.5" }),
      ),
    ).rejects.toThrow(/require a local database/);
  });

  it("rejects a database-name mismatch", async () => {
    await expect(
      verifyTestDatabaseIdentity(resolveLocal(), () =>
        fakeClient({ database: "varta" }),
      ),
    ).rejects.toThrow(/does not match/);
  });

  it("accepts an opted-in remote IP pin when the connected endpoint matches", async () => {
    const target: TestDatabaseTarget = resolveTestDatabaseTarget({
      rawUrl: "postgresql://203.0.113.10:5432/varta_test",
      allowRemote: "true",
      allowedHost: "203.0.113.10",
    });

    await expect(
      verifyTestDatabaseIdentity(target, () =>
        fakeClient({ clientAddress: "203.0.113.10", serverAddress: "203.0.113.10" }),
      ),
    ).resolves.toBeUndefined();
  });

  it("rejects an opted-in remote target when the endpoint does not match the pin", async () => {
    const target = resolveTestDatabaseTarget({
      rawUrl: "postgresql://203.0.113.10:5432/varta_test",
      allowRemote: "true",
      allowedHost: "203.0.113.10",
    });

    await expect(
      verifyTestDatabaseIdentity(target, () =>
        fakeClient({ clientAddress: "203.0.113.11", serverAddress: "203.0.113.11" }),
      ),
    ).rejects.toThrow(/does not match/);
  });
});
