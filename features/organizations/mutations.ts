import "server-only";
import { sql } from "drizzle-orm";
import {
  withUserTransaction,
  type VerifiedClaims,
} from "../../lib/db/with-user-transaction";
import {
  ConflictError,
  UnauthenticatedError,
  ValidationError,
} from "../../lib/observability/errors";
import {
  createOrganizationInputSchema,
  type CreateOrganizationInput,
} from "./schemas";

export type CreatedOrganization = {
  organizationId: string;
  slug: string;
};

// Drizzle wraps driver failures, so the SQLSTATE lives on the cause chain.
function postgresErrorCode(error: unknown): string | undefined {
  let current: unknown = error;

  for (let depth = 0; depth < 5 && current; depth += 1) {
    if (typeof current === "object" && current !== null && "code" in current) {
      const code = (current as { code?: unknown }).code;
      if (typeof code === "string") {
        return code;
      }
    }
    current = current instanceof Error ? current.cause : undefined;
  }

  return undefined;
}

export async function createOrganization(
  verifiedClaims: VerifiedClaims | null,
  input: CreateOrganizationInput,
): Promise<CreatedOrganization> {
  if (!verifiedClaims) {
    throw new UnauthenticatedError();
  }

  const parsed = createOrganizationInputSchema.safeParse(input);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues[0]?.message ?? "Invalid organisation",
    );
  }

  try {
    const rows = await withUserTransaction(verifiedClaims, async (tx) => {
      return tx.execute<{ id: string }>(
        sql`select private.create_organization(${parsed.data.name}, ${parsed.data.slug}) as id`,
        "objects",
      );
    });

    return { organizationId: rows[0].id, slug: parsed.data.slug };
  } catch (error) {
    const code = postgresErrorCode(error);

    // A unique violation is either the current slug on organisations or a
    // historical slug on organization_slugs; both are the slug field's conflict.
    if (code === "23505") {
      throw new ConflictError("slug");
    }

    // The definer raises 28000 when the bound claim is not a usable identity.
    if (code === "28000") {
      throw new UnauthenticatedError();
    }

    throw error;
  }
}
