import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  ConflictError,
  ProfileDeletedError,
  UnauthenticatedError,
} from "@/lib/observability/errors";

const mocks = vi.hoisted(() => ({
  withUserTransaction: vi.fn(),
}));

vi.mock("@/lib/db/with-user-transaction", () => ({
  withUserTransaction: mocks.withUserTransaction,
}));

import {
  createOrganization,
  updateOrganization,
} from "@/features/organizations/mutations";

const CLAIMS = {
  sub: "f1000000-0000-4000-8000-000000000001",
  claims: { sub: "f1000000-0000-4000-8000-000000000001" },
};
const ORG_ID = "f1100000-0000-4000-8000-000000000001";

function errorWithCause(message: string, cause?: unknown): Error {
  const error = new Error(message) as Error & { cause?: unknown };
  if (cause !== undefined) {
    error.cause = cause;
  }
  return error;
}

async function caught(promise: Promise<unknown>): Promise<unknown> {
  return promise.then(
    () => null,
    (error: unknown) => error,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("organization mutation error mapping", () => {
  it("maps a nested 23505 on create to the slug conflict", async () => {
    mocks.withUserTransaction.mockRejectedValue(
      errorWithCause(
        "query failed",
        errorWithCause("driver", { code: "23505", message: "duplicate slug" }),
      ),
    );

    const error = await caught(
      createOrganization(CLAIMS, { name: "Northwind", slug: "northwind" }),
    );

    expect(error).toBeInstanceOf(ConflictError);
    expect((error as ConflictError).code).toBe("slug");
  });

  it.each([
    ["28000", UnauthenticatedError],
    ["42501", ProfileDeletedError],
  ] as const)("maps nested %s on create to %s", async (code, expected) => {
    mocks.withUserTransaction.mockRejectedValue(
      errorWithCause("query failed", { code, message: "definer failure" }),
    );

    const error = await caught(
      createOrganization(CLAIMS, { name: "Northwind", slug: "northwind" }),
    );

    expect(error).toBeInstanceOf(expected);
  });

  it("maps a nested 23505 on update to the slug conflict", async () => {
    mocks.withUserTransaction.mockRejectedValue(
      errorWithCause("query failed", { code: "23505" }),
    );

    const error = await caught(
      updateOrganization(CLAIMS, ORG_ID, {
        name: "Northwind",
        slug: "northwind-renamed",
        expectedSlug: "northwind",
        expectedName: "Northwind",
      }),
    );

    expect(error).toBeInstanceOf(ConflictError);
    expect((error as ConflictError).code).toBe("slug");
  });

  it("does not follow a cause from a non-Error record", async () => {
    const dbError = {
      message: "plain wrapper",
      cause: { code: "23505", message: "duplicate slug" },
    };
    mocks.withUserTransaction.mockRejectedValue(dbError);

    const error = await caught(
      createOrganization(CLAIMS, { name: "Northwind", slug: "northwind" }),
    );

    expect(error).toBe(dbError);
  });

  it("stops looking for a code after five records", async () => {
    const dbError = errorWithCause(
      "d0",
      errorWithCause(
        "d1",
        errorWithCause(
          "d2",
          errorWithCause("d3", errorWithCause("d4", { code: "28000" })),
        ),
      ),
    );
    mocks.withUserTransaction.mockRejectedValue(dbError);

    const error = await caught(
      createOrganization(CLAIMS, { name: "Northwind", slug: "northwind" }),
    );

    expect(error).toBe(dbError);
  });

  it("rethrows errors with no Postgres code", async () => {
    const dbError = errorWithCause("network down", "not-an-object");
    mocks.withUserTransaction.mockRejectedValue(dbError);

    const error = await caught(
      createOrganization(CLAIMS, { name: "Northwind", slug: "northwind" }),
    );

    expect(error).toBe(dbError);
  });
});
