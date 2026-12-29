// Drizzle wraps driver failures, so the SQLSTATE, constraint and message live
// on the cause chain. Features historically walked different depths and message
// modes; the options keep those observable differences explicit.
export type PostgresErrorNode = {
  code?: string;
  constraint?: string;
  message?: string;
};

export type PostgresCodeRecord = PostgresErrorNode & { code: string };

export type PostgresErrorChain = {
  nodes: PostgresErrorNode[];
  record?: PostgresCodeRecord;
};

export type PostgresErrorChainOptions = {
  maxDepth: number;
  errorCausesOnly?: boolean;
  stopAtRecord?: boolean;
};

export function readPostgresErrorChain(
  error: unknown,
  options: PostgresErrorChainOptions,
): PostgresErrorChain {
  const nodes: PostgresErrorNode[] = [];
  let record: PostgresCodeRecord | undefined;
  let current: unknown = error;

  for (let depth = 0; depth < options.maxDepth && current; depth += 1) {
    if (typeof current !== "object" || current === null) {
      break;
    }

    const candidate = current as {
      code?: unknown;
      constraint?: unknown;
      message?: unknown;
      cause?: unknown;
    };
    const node: PostgresErrorNode = {};
    if (typeof candidate.code === "string") {
      node.code = candidate.code;
    }
    if (typeof candidate.constraint === "string") {
      node.constraint = candidate.constraint;
    }
    if (typeof candidate.message === "string") {
      node.message = candidate.message;
    }
    nodes.push(node);

    if (!record && node.code !== undefined) {
      record = { ...node, code: node.code };
      if (options.stopAtRecord) {
        break;
      }
    }

    current = options.errorCausesOnly
      ? current instanceof Error
        ? current.cause
        : undefined
      : candidate.cause;
  }

  return { nodes, record };
}

export function joinPostgresMessages(
  nodes: readonly PostgresErrorNode[],
): string {
  return nodes
    .flatMap((node) => (node.message === undefined ? [] : [node.message]))
    .join(" | ");
}

export function firstPostgresMessage(
  nodes: readonly PostgresErrorNode[],
): string | undefined {
  let message: string | undefined;
  for (const node of nodes) {
    if (node.message !== undefined && !message) {
      message = node.message;
    }
  }
  return message;
}
