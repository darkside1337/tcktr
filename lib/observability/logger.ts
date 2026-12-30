import "server-only";
import { isCodedError } from "./errors";

// Structured server logging (SPEC §16). Metadata only: never pass or log raw
// headers, cookies, tokens, JWT claims, emails, or message/internal-note bodies.
const REQUEST_ID_HEADER = "x-request-id";

const SQLSTATE_PATTERN = /^[0-9A-Z]{5}$/;
const MAX_CAUSE_DEPTH = 8;

export type LogContext = {
  route?: string;
  action?: string;
  assignmentId?: string;
};

type ErrorDetails = {
  errorName: string;
  code?: string;
  sqlState?: string;
  constraint?: string;
};

type LogRecord = {
  timestamp: string;
  level: "error";
  event: string;
  requestId: string | null;
  errorName: string;
  code?: string;
  sqlState?: string;
  constraint?: string;
  route?: string;
  action?: string;
  assignmentId?: string;
};

function safeRead(value: unknown, key: string): unknown {
  if (
    (typeof value !== "object" && typeof value !== "function") ||
    value === null
  ) {
    return undefined;
  }
  try {
    return (value as Record<string, unknown>)[key];
  } catch {
    return undefined;
  }
}

function errorNameOf(error: unknown): string {
  const name = safeRead(error, "name");
  if (typeof name === "string" && name.trim() !== "") {
    return name;
  }

  const constructor = safeRead(error, "constructor");
  const constructorName = safeRead(constructor, "name");
  if (typeof constructorName === "string" && constructorName !== "") {
    return constructorName;
  }

  return "UnknownError";
}

function codedCodeOf(error: unknown): string | undefined {
  try {
    if (isCodedError(error)) {
      return error.code;
    }
  } catch {
    return undefined;
  }
  const code = safeRead(error, "code");
  if (
    typeof code === "string" &&
    code.trim() !== "" &&
    !SQLSTATE_PATTERN.test(code)
  ) {
    return code;
  }
  return undefined;
}

function describeError(error: unknown): ErrorDetails {
  const details: ErrorDetails = { errorName: errorNameOf(error) };
  const code = codedCodeOf(error);
  if (code !== undefined) {
    details.code = code;
  }

  const seen = new Set<unknown>();
  let current: unknown = error;
  for (
    let depth = 0;
    current !== undefined &&
    current !== null &&
    depth < MAX_CAUSE_DEPTH &&
    !seen.has(current);
    depth += 1
  ) {
    seen.add(current);

    const rawCode = safeRead(current, "code");
    if (
      details.sqlState === undefined &&
      typeof rawCode === "string" &&
      SQLSTATE_PATTERN.test(rawCode)
    ) {
      details.sqlState = rawCode;
    }

    const rawConstraint = safeRead(current, "constraint");
    if (
      details.constraint === undefined &&
      typeof rawConstraint === "string" &&
      rawConstraint.trim() !== ""
    ) {
      details.constraint = rawConstraint;
    }

    current = safeRead(current, "cause");
  }

  return details;
}

async function readRequestId(): Promise<string | null> {
  try {
    const nextHeaders = await import("next/headers");
    const getHeaders = (nextHeaders as { headers?: unknown }).headers;
    if (typeof getHeaders !== "function") {
      return null;
    }
    const requestHeaders = (await (getHeaders as () => Promise<unknown>)()) as {
      get?: (name: string) => string | null;
    };
    if (typeof requestHeaders?.get !== "function") {
      return null;
    }
    const value = requestHeaders.get(REQUEST_ID_HEADER);
    return typeof value === "string" && value.trim() !== "" ? value : null;
  } catch {
    return null;
  }
}

function safeContextValue(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() !== "" ? value : undefined;
}

export async function logError(
  event: string,
  error: unknown,
  context: LogContext = {},
): Promise<void> {
  const requestId = await readRequestId();
  const details = describeError(error);
  const route = safeContextValue(context.route);
  const action = safeContextValue(context.action);
  const assignmentId = safeContextValue(context.assignmentId);

  const record: LogRecord = {
    timestamp: new Date().toISOString(),
    level: "error",
    event,
    requestId,
    errorName: details.errorName,
    ...(details.code !== undefined ? { code: details.code } : {}),
    ...(details.sqlState !== undefined ? { sqlState: details.sqlState } : {}),
    ...(details.constraint !== undefined
      ? { constraint: details.constraint }
      : {}),
    ...(route !== undefined ? { route } : {}),
    ...(action !== undefined ? { action } : {}),
    ...(assignmentId !== undefined ? { assignmentId } : {}),
  };

  console.error(JSON.stringify(record));
}
