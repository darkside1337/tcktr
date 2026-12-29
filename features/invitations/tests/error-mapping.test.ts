import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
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
  acceptInvitation,
  createInvitation,
} from "@/features/invitations/mutations";

const CLAIMS = {
  sub: "b1000000-0000-4000-8000-000000000001",
  claims: { sub: "b1000000-0000-4000-8000-000000000001" },
};
const ORG_ID = "b1100000-0000-4000-8000-000000000001";
const TOKEN = "a".repeat(43);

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

describe("invitation error mapping", () => {
  it("joins messages so profile_deleted in the outer wrapper is found", async () => {
    mocks.withUserTransaction.mockRejectedValue(
      errorWithCause("profile_deleted", {
        code: "42501",
        message: "accept failed",
      }),
    );

    const error = await caught(acceptInvitation(CLAIMS, TOKEN));

    expect(error).toBeInstanceOf(ProfileDeletedError);
  });

  it("joins messages so profile_deleted in a non-Error cause is found", async () => {
    mocks.withUserTransaction.mockRejectedValue(
      errorWithCause("accept failed", {
        code: "42501",
        message: "profile_deleted",
      }),
    );

    const error = await caught(acceptInvitation(CLAIMS, TOKEN));

    expect(error).toBeInstanceOf(ProfileDeletedError);
  });

  it("maps 42501 without profile_deleted to ForbiddenError", async () => {
    mocks.withUserTransaction.mockRejectedValue(
      errorWithCause("accept failed", {
        code: "42501",
        message: "email_mismatch",
      }),
    );

    const error = await caught(acceptInvitation(CLAIMS, TOKEN));

    expect(error).toBeInstanceOf(ForbiddenError);
    expect(error).not.toBeInstanceOf(ProfileDeletedError);
  });

  it("joins messages to classify acceptance conflicts", async () => {
    mocks.withUserTransaction.mockRejectedValue(
      errorWithCause("membership_role_conflict", {
        code: "23514",
        message: "check violation",
      }),
    );

    const error = await caught(acceptInvitation(CLAIMS, TOKEN));

    expect(error).toBeInstanceOf(ConflictError);
    expect((error as ConflictError).code).toBe("membership_role_conflict");
  });

  it.each([
    ["P0002", NotFoundError],
    ["28000", UnauthenticatedError],
  ] as const)("maps nested %s on acceptance", async (code, expected) => {
    mocks.withUserTransaction.mockRejectedValue(
      errorWithCause("accept failed", { code, message: "driver failure" }),
    );

    const error = await caught(acceptInvitation(CLAIMS, TOKEN));

    expect(error).toBeInstanceOf(expected);
  });

  it("walks up to six records", async () => {
    const dbError = errorWithCause(
      "d0",
      errorWithCause(
        "d1",
        errorWithCause(
          "d2",
          errorWithCause(
            "d3",
            errorWithCause("d4", { code: "28000", message: "at limit" }),
          ),
        ),
      ),
    );
    mocks.withUserTransaction.mockRejectedValue(dbError);

    const error = await caught(acceptInvitation(CLAIMS, TOKEN));

    expect(error).toBeInstanceOf(UnauthenticatedError);
  });

  it("does not walk past the sixth record", async () => {
    const dbError = errorWithCause(
      "d0",
      errorWithCause(
        "d1",
        errorWithCause(
          "d2",
          errorWithCause(
            "d3",
            errorWithCause(
              "d4",
              errorWithCause("d5", { code: "28000", message: "too deep" }),
            ),
          ),
        ),
      ),
    );
    mocks.withUserTransaction.mockRejectedValue(dbError);

    const error = await caught(acceptInvitation(CLAIMS, TOKEN));

    expect(error).toBe(dbError);
  });

  it("rethrows errors with non-object causes", async () => {
    const dbError = errorWithCause("network down", "not-an-object");
    mocks.withUserTransaction.mockRejectedValue(dbError);

    const error = await caught(acceptInvitation(CLAIMS, TOKEN));

    expect(error).toBe(dbError);
  });

  it.each([
    ["23505", ConflictError, "email_pending"],
    ["23503", NotFoundError, undefined],
  ] as const)(
    "maps write failure %s to the expected error",
    async (code, expected, expectedCode) => {
      mocks.withUserTransaction.mockRejectedValue(
        errorWithCause("insert failed", { code, message: "write failure" }),
      );

      const error = await caught(
        createInvitation(CLAIMS, ORG_ID, {
          email: "grace@northwind.co",
          role: "agent",
        }),
      );

      expect(error).toBeInstanceOf(expected);
      if (expectedCode) {
        expect((error as ConflictError).code).toBe(expectedCode);
      }
    },
  );
});
