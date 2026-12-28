import "server-only";
import { sql } from "drizzle-orm";
import {
  withUserTransaction,
  type VerifiedClaims,
} from "@/lib/db/with-user-transaction";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  OrganizationChangedError,
  ProfileDeletedError,
  UnauthenticatedError,
  ValidationError,
} from "@/lib/observability/errors";
import {
  createOrganizationInputSchema,
  organizationIdSchema,
  updateOrganizationInputSchema,
  validationErrorCode,
  type CreateOrganizationInput,
  type UpdateOrganizationInput,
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

export type UpdatedOrganization = {
  organizationId: string;
  name: string;
  slug: string;
  previousSlug: string;
  slugChanged: boolean;
};

export async function updateOrganization(
  verifiedClaims: VerifiedClaims | null,
  organizationId: string,
  input: UpdateOrganizationInput,
): Promise<UpdatedOrganization> {
  if (!verifiedClaims) {
    throw new UnauthenticatedError();
  }

  const target = organizationIdSchema.safeParse(organizationId);
  if (!target.success) {
    throw new ValidationError({
      code: validationErrorCode(target.error.issues),
    });
  }

  const parsed = updateOrganizationInputSchema.safeParse(input);
  if (!parsed.success) {
    throw new ValidationError({
      code: validationErrorCode(parsed.error.issues),
    });
  }

  try {
    return await withUserTransaction(verifiedClaims, async (tx) => {
      const identity = await tx.execute<{ id: string | null }>(
        sql`select private.current_user_id()::text as id`,
        "objects",
      );
      if (!identity[0]?.id) {
        throw new UnauthenticatedError();
      }

      const capability = await tx.execute<{ allowed: boolean }>(
        sql`select private.is_active_admin_or_owner(${target.data}) as allowed`,
        "objects",
      );
      if (!capability[0]?.allowed) {
        throw new ForbiddenError();
      }

      const current = await tx.execute<{ name: string; slug: string }>(
        sql`select name, slug from public.organizations where id = ${target.data}`,
        "objects",
      );
      const currentRow = current[0];
      if (!currentRow) {
        throw new NotFoundError();
      }
      const previousSlug = currentRow.slug;
      if (
        previousSlug !== parsed.data.expectedSlug ||
        currentRow.name !== parsed.data.expectedName
      ) {
        throw new OrganizationChangedError();
      }

      // The P1 trigger appends the new slug to organization_slugs; this
      // mutation must not write history itself (SPEC §6.5 P-10). The slug and
      // name predicates are the optimistic-concurrency check against a stale
      // page.
      const updated = await tx.execute<{ name: string; slug: string }>(
        sql`update public.organizations
               set name = ${parsed.data.name}, slug = ${parsed.data.slug}
             where id = ${target.data}
               and slug = ${parsed.data.expectedSlug}
               and name = ${parsed.data.expectedName}
             returning name, slug`,
        "objects",
      );
      const row = updated[0];
      if (!row) {
        throw new OrganizationChangedError();
      }

      return {
        organizationId: target.data,
        name: row.name,
        slug: row.slug,
        previousSlug,
        slugChanged: row.slug !== previousSlug,
      };
    });
  } catch (error) {
    // Another organisation's current slug (organizations_slug_key) or a
    // historical slug rejected by the trigger are both the slug field.
    if (postgresErrorCode(error) === "23505") {
      throw new ConflictError({ code: "slug" });
    }

    throw error;
  }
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
    throw new ValidationError({
      code: validationErrorCode(parsed.error.issues),
    });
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
      throw new ConflictError({ code: "slug" });
    }

    // The definer raises 28000 when the bound claim is not a usable identity.
    if (code === "28000") {
      throw new UnauthenticatedError();
    }

    // The definer raises 42501 profile_deleted for an anonymised profile.
    if (code === "42501") {
      throw new ProfileDeletedError();
    }

    throw error;
  }
}
