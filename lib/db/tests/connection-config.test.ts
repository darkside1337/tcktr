import { rootCertificates } from "node:tls";
import pg from "pg";
import { describe, expect, it } from "vitest";
import {
  buildDatabaseConnectionConfig,
  buildWorkerDatabaseConnectionConfig,
  DatabaseConfigError,
} from "@/lib/db/connection-config";

const VALID_PEM = rootCertificates[0];
const VALID_CA = Buffer.from(VALID_PEM, "utf8").toString("base64");

const HOSTED_URL =
  "postgresql://tcktr_login:super-secret-password@aws-0-us-east-1.pooler.supabase.com:5432/postgres";

type ClientInternals = {
  connectionParameters: { host: string; ssl: unknown };
};

// Next.js augments ProcessEnv with a required NODE_ENV; tests pass only the
// variables relevant to each case.
function env(vars: Record<string, string | undefined>): NodeJS.ProcessEnv {
  return vars as NodeJS.ProcessEnv;
}

function captureError(fn: () => unknown): Error {
  try {
    fn();
  } catch (error) {
    if (error instanceof Error) return error;
    throw error;
  }
  throw new Error("expected function to throw");
}

describe("buildDatabaseConnectionConfig", () => {
  it.each([
    "postgresql://tcktr_login:pw@localhost:54322/postgres",
    "postgresql://tcktr_login:pw@LOCALHOST:54322/postgres",
    "postgresql://tcktr_login:pw@127.0.0.1:54322/postgres",
    "postgresql://tcktr_login:pw@[::1]:54322/postgres",
  ])("uses ssl:false for loopback %s", (connectionString) => {
    const config = buildDatabaseConnectionConfig(
      connectionString,
      env({
        NODE_ENV: "production",
        PGSSLMODE: "require",
      }),
    );

    expect(config).toEqual({ connectionString, ssl: false });
  });

  it.each(["development", "test", "production"] as const)(
    "uses verified TLS for non-loopback hosts in %s",
    (nodeEnv) => {
      const config = buildDatabaseConnectionConfig(
        HOSTED_URL,
        env({
          NODE_ENV: nodeEnv,
          DATABASE_SSL_CA: VALID_CA,
        }),
      );

      expect(config).toEqual({
        connectionString: HOSTED_URL,
        ssl: { ca: VALID_PEM, rejectUnauthorized: true },
      });

      const client = new pg.Client({
        connectionString: config.connectionString,
        ssl: config.ssl,
      });
      const params = (client as unknown as ClientInternals)
        .connectionParameters;
      expect(params.host).toBe("aws-0-us-east-1.pooler.supabase.com");
      expect(params.ssl).toMatchObject({
        ca: VALID_PEM,
        rejectUnauthorized: true,
      });
    },
  );

  it("accepts a multi-certificate PEM bundle", () => {
    const bundle = `${rootCertificates[0]}\n${rootCertificates[1]}`;
    const config = buildDatabaseConnectionConfig(
      HOSTED_URL,
      env({
        DATABASE_SSL_CA: Buffer.from(bundle, "utf8").toString("base64"),
      }),
    );

    expect(config.ssl).toEqual({
      ca: bundle,
      rejectUnauthorized: true,
    });
  });

  it.each([
    ["missing", undefined],
    ["empty", ""],
    ["whitespace-only", "   \n\t"],
  ])("fails closed when DATABASE_SSL_CA is %s", (_label, ca) => {
    const vars: Record<string, string | undefined> = {};
    if (ca !== undefined) vars.DATABASE_SSL_CA = ca;

    const error = captureError(() =>
      buildDatabaseConnectionConfig(HOSTED_URL, env(vars)),
    );

    expect(error).toBeInstanceOf(DatabaseConfigError);
    expect(error.message).toContain("DATABASE_SSL_CA");
    expect(error.message).not.toContain("super-secret-password");
    expect(error.message).not.toContain("pooler.supabase.com");
  });

  it.each([
    ["invalid base64", "not valid base64!!!"],
    [
      "decoded non-PEM",
      Buffer.from("just some text", "utf8").toString("base64"),
    ],
    [
      "malformed PEM",
      Buffer.from(
        "-----BEGIN CERTIFICATE-----\nnot-a-certificate\n-----END CERTIFICATE-----",
        "utf8",
      ).toString("base64"),
    ],
    [
      "PEM with trailing garbage",
      Buffer.from(`${VALID_PEM}\ntrailing garbage`, "utf8").toString("base64"),
    ],
  ])("rejects DATABASE_SSL_CA with %s", (_label, ca) => {
    const error = captureError(() =>
      buildDatabaseConnectionConfig(HOSTED_URL, env({ DATABASE_SSL_CA: ca })),
    );

    expect(error).toBeInstanceOf(DatabaseConfigError);
    expect(error.message).toContain("DATABASE_SSL_CA");
    expect(error.message).not.toContain(ca);
    expect(error.message).not.toContain("super-secret-password");
    expect(error.message).not.toContain("pooler.supabase.com");
  });

  it.each([
    [
      "malformed URL",
      "not a url postgres://user:super-secret-password@host/db",
    ],
    ["non-postgres protocol", "mysql://user:super-secret-password@host/db"],
    ["missing host", "postgresql:///postgres"],
  ])("rejects %s without echoing the URL", (_label, connectionString) => {
    const error = captureError(() =>
      buildDatabaseConnectionConfig(
        connectionString,
        env({ DATABASE_SSL_CA: VALID_CA }),
      ),
    );

    expect(error).toBeInstanceOf(DatabaseConfigError);
    expect(error.message).not.toContain("super-secret-password");
    expect(error.message).not.toContain(connectionString);
  });

  it.each([
    "sslmode=disable",
    "sslmode=no-verify",
    "sslmode=require",
    "sslmode=verify-full",
    "SSLMode=disable",
    "ssl=true",
    "ssl=0",
    "sslrootcert=/tmp/ca.crt",
    "sslcert=/tmp/client.crt",
    "sslkey=/tmp/client.key",
    "sslnegotiation=direct",
    "uselibpqcompat=true",
    "host=127.0.0.1",
    "hostaddr=127.0.0.1",
  ])("rejects unsafe query parameter %s on non-loopback", (query) => {
    const connectionString = `${HOSTED_URL}?${query}`;
    const error = captureError(() =>
      buildDatabaseConnectionConfig(
        connectionString,
        env({ DATABASE_SSL_CA: VALID_CA }),
      ),
    );

    expect(error).toBeInstanceOf(DatabaseConfigError);
    expect(error.message).not.toContain("super-secret-password");
  });

  it("rejects unsafe query overrides on loopback too", () => {
    for (const query of ["sslmode=disable", "host=db.example.com"]) {
      const error = captureError(() =>
        buildDatabaseConnectionConfig(
          `postgresql://tcktr_login:pw@127.0.0.1:54322/postgres?${query}`,
          env({}),
        ),
      );
      expect(error).toBeInstanceOf(DatabaseConfigError);
    }
  });

  it("preserves allowed non-SSL query parameters", () => {
    const connectionString = `${HOSTED_URL}?options=-c%20jit%3Dfalse`;
    const config = buildDatabaseConnectionConfig(
      connectionString,
      env({ DATABASE_SSL_CA: VALID_CA }),
    );

    expect(config.connectionString).toBe(connectionString);
    expect(config.ssl).toEqual({
      ca: VALID_PEM,
      rejectUnauthorized: true,
    });
  });

  it("is not overridden by PGSSLMODE for either host class", () => {
    expect(
      buildDatabaseConnectionConfig(
        HOSTED_URL,
        env({ DATABASE_SSL_CA: VALID_CA, PGSSLMODE: "disable" }),
      ).ssl,
    ).toEqual({ ca: VALID_PEM, rejectUnauthorized: true });

    expect(
      buildDatabaseConnectionConfig(
        "postgresql://tcktr_login:pw@localhost:54322/postgres",
        env({ PGSSLMODE: "no-verify" }),
      ).ssl,
    ).toBe(false);
  });
});

describe("buildWorkerDatabaseConnectionConfig", () => {
  it.each([
    "postgresql://tcktr_login:pw@hyperdrive.example.com:5432/postgres",
    "postgresql://tcktr_login:pw@hyperdrive.example.com:5432/postgres?sslmode=require",
    "postgresql://tcktr_login:pw@127.0.0.1:54322/postgres",
  ])(
    "preserves the Hyperdrive connection string %s without DATABASE_SSL_CA",
    (connectionString) => {
      const originalCa = process.env.DATABASE_SSL_CA;
      delete process.env.DATABASE_SSL_CA;
      try {
        const config = buildWorkerDatabaseConnectionConfig(connectionString);

        expect(config).toEqual({ connectionString });
      } finally {
        if (originalCa !== undefined) {
          process.env.DATABASE_SSL_CA = originalCa;
        }
      }
    },
  );

  it("lets pg parse Hyperdrive TLS parameters without injecting a CA", () => {
    const connectionString =
      "postgresql://tcktr_login:pw@hyperdrive.example.com:5432/postgres?sslmode=require";
    const config = buildWorkerDatabaseConnectionConfig(connectionString);
    const client = new pg.Client({
      connectionString: config.connectionString,
    });
    const params = (client as unknown as ClientInternals).connectionParameters;

    expect(params.host).toBe("hyperdrive.example.com");
    expect(params.ssl).toBeTruthy();
    expect(params.ssl).not.toHaveProperty("ca");

    // The Node/local path still rejects the same query parameter.
    expect(
      captureError(() =>
        buildDatabaseConnectionConfig(
          connectionString,
          env({ DATABASE_SSL_CA: VALID_CA }),
        ),
      ),
    ).toBeInstanceOf(DatabaseConfigError);
  });

  it.each(["host=127.0.0.1", "hostaddr=127.0.0.1", "Host=other.example.com"])(
    "rejects the host redirect query parameter %s",
    (query) => {
      const error = captureError(() =>
        buildWorkerDatabaseConnectionConfig(
          `postgresql://tcktr_login:pw@hyperdrive.example.com:5432/postgres?${query}`,
        ),
      );

      expect(error).toBeInstanceOf(DatabaseConfigError);
      expect(error.message).not.toContain("super-secret-password");
    },
  );

  it.each([
    [
      "malformed URL",
      "not a url postgres://user:super-secret-password@host/db",
    ],
    ["non-postgres protocol", "mysql://user:super-secret-password@host/db"],
    ["missing host", "postgresql:///postgres"],
    ["empty string", ""],
  ])(
    "rejects %s without echoing the connection string",
    (_label, connectionString) => {
      const error = captureError(() =>
        buildWorkerDatabaseConnectionConfig(connectionString),
      );

      expect(error).toBeInstanceOf(DatabaseConfigError);
      expect(error.message).not.toContain("super-secret-password");
      if (connectionString) {
        expect(error.message).not.toContain(connectionString);
      }
    },
  );
});
