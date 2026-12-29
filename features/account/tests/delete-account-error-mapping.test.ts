import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  NotFoundError,
  UnauthenticatedError,
} from "@/lib/observability/errors";

const mocks = vi.hoisted(() => ({
  withUserTransaction: vi.fn(),
}));

vi.mock("@/lib/db/with-user-transaction", () => ({
  withUserTransaction: mocks.withUserTransaction,
}));

import { deleteOwnAccount } from "@/features/account/mutations";

const CLAIMS = {
  sub: "d1000000-0000-4000-8000-000000000001",
  claims: { sub: "d1000000-0000-4000-8000-000000000001" },
};
const EMAIL = "tom.okafor@northwind.co";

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

describe("deleteOwnAccount error mapping", () => {
  it.each([
    ["28000", UnauthenticatedError],
    ["P0002", NotFoundError],
  ] as const)(
    "maps %s from a nested non-Error cause",
    async (code, expected) => {
      mocks.withUserTransaction.mockRejectedValue(
        errorWithCause("delete failed", { code, message: "driver failure" }),
      );

      const error = await caught(
        deleteOwnAccount(CLAIMS, { confirmation: EMAIL }, EMAIL),
      );

      expect(error).toBeInstanceOf(expected);
    },
  );

  it("maps a plain-object root failure with 28000", async () => {
    const dbError = { code: "28000", message: "definer failure" };
    mocks.withUserTransaction.mockRejectedValue(dbError);

    const error = await caught(
      deleteOwnAccount(CLAIMS, { confirmation: EMAIL }, EMAIL),
    );

    expect(error).toBeInstanceOf(UnauthenticatedError);
  });

  it("walks up to eight records", async () => {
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
              errorWithCause(
                "d5",
                errorWithCause("d6", { code: "28000", message: "deep" }),
              ),
            ),
          ),
        ),
      ),
    );
    mocks.withUserTransaction.mockRejectedValue(dbError);

    const error = await caught(
      deleteOwnAccount(CLAIMS, { confirmation: EMAIL }, EMAIL),
    );

    expect(error).toBeInstanceOf(UnauthenticatedError);
  });

  it("stops after eight records", async () => {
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
              errorWithCause(
                "d5",
                errorWithCause(
                  "d6",
                  errorWithCause("d7", { code: "28000", message: "too deep" }),
                ),
              ),
            ),
          ),
        ),
      ),
    );
    mocks.withUserTransaction.mockRejectedValue(dbError);

    const error = await caught(
      deleteOwnAccount(CLAIMS, { confirmation: EMAIL }, EMAIL),
    );

    expect(error).toBe(dbError);
  });

  it("rethrows errors when the cause is not an object", async () => {
    const dbError = errorWithCause("network down", "not-an-object");
    mocks.withUserTransaction.mockRejectedValue(dbError);

    const error = await caught(
      deleteOwnAccount(CLAIMS, { confirmation: EMAIL }, EMAIL),
    );

    expect(error).toBe(dbError);
  });
});
