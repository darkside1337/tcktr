import { describe, expect, it } from "vitest";
import {
  firstPostgresMessage,
  joinPostgresMessages,
  readPostgresErrorChain,
} from "@/lib/db/postgres-error";

function errorWithCause(message: string, cause?: unknown): Error {
  const error = new Error(message) as Error & { cause?: unknown };
  if (cause !== undefined) {
    error.cause = cause;
  }
  return error;
}

describe("readPostgresErrorChain", () => {
  it.each(["23505", "28000", "42501"])(
    "captures SQLSTATE %s with the code-bearing record",
    (code) => {
      const chain = readPostgresErrorChain(
        errorWithCause("wrapper", {
          code,
          constraint: "some_constraint",
          message: "driver failure",
        }),
        { maxDepth: 6 },
      );

      expect(chain.record).toEqual({
        code,
        constraint: "some_constraint",
        message: "driver failure",
      });
      expect(chain.nodes).toHaveLength(2);
    },
  );

  it("keeps the first code record while collecting the full chain", () => {
    const chain = readPostgresErrorChain(
      errorWithCause("wrapper", {
        code: "23505",
        constraint: "slug_key",
        message: "duplicate",
        cause: {
          code: "28000",
          message: "later",
        },
      }),
      { maxDepth: 5 },
    );

    expect(chain.record).toEqual({
      code: "23505",
      constraint: "slug_key",
      message: "duplicate",
    });
    expect(chain.nodes).toHaveLength(3);
    expect(joinPostgresMessages(chain.nodes)).toBe(
      "wrapper | duplicate | later",
    );
    expect(firstPostgresMessage(chain.nodes)).toBe("wrapper");
  });

  it("counts the original error as the first record and enforces maxDepth", () => {
    const chain = readPostgresErrorChain(
      errorWithCause(
        "d0",
        errorWithCause("d1", errorWithCause("d2", { code: "42501" })),
      ),
      { maxDepth: 3 },
    );

    expect(chain.nodes).toHaveLength(3);
    expect(chain.record).toBeUndefined();
  });

  it("follows any object cause by default and only Error causes on request", () => {
    const dbError = errorWithCause("wrapper", {
      message: "plain",
      cause: { code: "28000", message: "deep" },
    });

    const full = readPostgresErrorChain(dbError, { maxDepth: 5 });
    expect(full.record?.code).toBe("28000");
    expect(full.nodes).toHaveLength(3);

    const errorsOnly = readPostgresErrorChain(dbError, {
      maxDepth: 5,
      errorCausesOnly: true,
    });
    expect(errorsOnly.record).toBeUndefined();
    expect(errorsOnly.nodes).toHaveLength(2);
  });

  it("stops at non-object and missing causes", () => {
    const primitiveCause = readPostgresErrorChain(
      errorWithCause("wrapper", "not-an-object"),
      { maxDepth: 5 },
    );
    expect(primitiveCause.nodes).toHaveLength(1);
    expect(primitiveCause.record).toBeUndefined();

    const missingCause = readPostgresErrorChain(new Error("wrapper"), {
      maxDepth: 5,
    });
    expect(missingCause.nodes).toHaveLength(1);
    expect(missingCause.record).toBeUndefined();

    const nonObjectRoot = readPostgresErrorChain("boom", { maxDepth: 5 });
    expect(nonObjectRoot.nodes).toEqual([]);
    expect(nonObjectRoot.record).toBeUndefined();
  });

  it("ignores non-string codes and keeps looking deeper", () => {
    const chain = readPostgresErrorChain(
      errorWithCause("wrapper", {
        code: 23505,
        cause: { code: "42501", message: "forbidden" },
      }),
      { maxDepth: 5 },
    );

    expect(chain.record).toEqual({ code: "42501", message: "forbidden" });
  });

  it("can stop at the code record so later messages are not considered", () => {
    const dbError = errorWithCause("wrapper", {
      code: "23514",
      message: "record",
      cause: { message: "deeper" },
    });

    const stopped = readPostgresErrorChain(dbError, {
      maxDepth: 5,
      stopAtRecord: true,
    });
    expect(stopped.nodes).toHaveLength(2);
    expect(joinPostgresMessages(stopped.nodes)).toBe("wrapper | record");

    const full = readPostgresErrorChain(dbError, { maxDepth: 5 });
    expect(full.nodes).toHaveLength(3);
    expect(joinPostgresMessages(full.nodes)).toBe("wrapper | record | deeper");
  });
});

describe("postgres message selection", () => {
  it("joins every string message including empty ones", () => {
    expect(
      joinPostgresMessages([
        { message: "first" },
        {},
        { message: "" },
        { message: "last" },
      ]),
    ).toBe("first |  | last");
  });

  it("takes the first non-empty message, matching truthy replacement", () => {
    expect(firstPostgresMessage([{ message: "" }, { message: "second" }])).toBe(
      "second",
    );
    expect(firstPostgresMessage([{ message: "" }])).toBe("");
    expect(firstPostgresMessage([{}, { message: "only" }])).toBe("only");
    expect(firstPostgresMessage([{}])).toBeUndefined();
  });
});
