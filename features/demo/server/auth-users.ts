import "server-only";
import { randomBytes } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { deleteAuthUser } from "@/lib/auth/admin";
import { getSupabaseUrl } from "@/lib/auth/env";
import {
  DEMO_PEOPLE,
  DEMO_PERSONAS,
  type DemoPersonaKey,
} from "@/features/demo/domain";

export type DemoAuthUser = {
  id: string;
  email: string;
};

export type DemoAuthUserEntry = {
  userId: string;
  persona: DemoPersonaKey;
};

export type DemoAuthOwnershipState = "verified" | "missing" | "unverified";

export type DemoAuthDeletionResult = {
  deleted: string[];
  missing: string[];
  unverified: DemoAuthUserEntry[];
};

export class DemoAuthUserError extends Error {
  readonly code: "duplicate_email" | "create_failed";

  constructor(code: "duplicate_email" | "create_failed", message: string) {
    super(message);
    this.name = "DemoAuthUserError";
    this.code = code;
  }
}

function requiredSecretKey(): string {
  const value = process.env.SUPABASE_SECRET_KEY;
  if (!value) {
    throw new Error(
      "SUPABASE_SECRET_KEY is not set; demo provisioning cannot run",
    );
  }
  return value;
}

function demoAdminClient(): SupabaseClient {
  return createClient(getSupabaseUrl(), requiredSecretKey(), {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

function generatePassword(): string {
  return randomBytes(32).toString("base64url");
}

export function demoPersonaEmail(
  assignmentId: string,
  persona: DemoPersonaKey,
): string {
  return `demo-${assignmentId.toLowerCase()}-${persona}@demo.invalid`;
}

export function isDemoPersonaEmailForAssignment(
  email: string | null | undefined,
  assignmentId: string,
): boolean {
  if (!email) return false;
  const normalized = email.toLowerCase();
  return DEMO_PERSONAS.some(
    (persona) =>
      normalized === demoPersonaEmail(assignmentId, persona).toLowerCase(),
  );
}

function isDuplicateEmailError(error: {
  code?: string;
  message?: string;
  status?: number;
}): boolean {
  const code = (error.code ?? "").toLowerCase();
  if (
    code === "email_exists" ||
    code === "user_already_exists" ||
    code === "email_address_exists"
  ) {
    return true;
  }
  return /already.*(registered|exists)|email.*exists/i.test(
    error.message ?? "",
  );
}

function isNotFoundUserError(error: {
  status?: number;
  statusCode?: string | number;
  message?: string;
}): boolean {
  const status = Number(error.status ?? error.statusCode);
  if (status === 404) return true;
  return /not found|does not exist|no such user|user_not_found/i.test(
    error.message ?? "",
  );
}

export async function createDemoAuthUser(input: {
  assignmentId: string;
  persona: DemoPersonaKey;
}): Promise<DemoAuthUser> {
  const email = demoPersonaEmail(input.assignmentId, input.persona);
  const password = generatePassword();
  const { data, error } = await demoAdminClient().auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    app_metadata: {
      tcktr_demo: true,
      demo_assignment_id: input.assignmentId,
      demo_persona: input.persona,
    },
    user_metadata: { full_name: DEMO_PEOPLE[input.persona].name },
  });
  if (error || !data.user) {
    if (error && isDuplicateEmailError(error)) {
      throw new DemoAuthUserError(
        "duplicate_email",
        "A demo persona email already exists; existing user was left untouched",
      );
    }
    throw new DemoAuthUserError(
      "create_failed",
      "Could not create a demo auth user",
    );
  }
  return { id: data.user.id, email: data.user.email ?? email };
}

export async function updateDemoAuthUserPassword(
  userId: string,
): Promise<string> {
  const password = generatePassword();
  const { error } = await demoAdminClient().auth.admin.updateUserById(userId, {
    password,
  });
  if (error) {
    throw new Error("Could not prepare a demo session");
  }
  return password;
}

// Best-effort server-side revocation of a demo persona session using the old
// session's access JWT. GoTrue revokes the refresh session; an unexpired
// stateless access JWT still verifies locally until it expires.
export async function revokeDemoAuthSession(
  accessToken: string,
): Promise<void> {
  const { error } = await demoAdminClient().auth.admin.signOut(
    accessToken,
    "global",
  );
  if (error) {
    throw new Error(
      `Could not revoke demo auth session: ${error.message ?? "unknown error"}`,
    );
  }
}

export async function verifyDemoAuthUser(
  assignmentId: string,
  entry: DemoAuthUserEntry,
): Promise<DemoAuthOwnershipState> {
  const { data, error } = await demoAdminClient().auth.admin.getUserById(
    entry.userId,
  );
  if (error) {
    if (isNotFoundUserError(error)) return "missing";
    throw new Error("Could not verify a demo auth user");
  }
  if (!data.user) return "missing";
  const meta = data.user.app_metadata as Record<string, unknown> | undefined;
  if (
    meta?.tcktr_demo === true &&
    meta.demo_assignment_id === assignmentId &&
    meta.demo_persona === entry.persona &&
    DEMO_PERSONAS.includes(entry.persona)
  ) {
    return "verified";
  }
  return "unverified";
}

// Deletes only identities whose admin-controlled metadata matches the exact
// assignment/persona slot. All entries are verified first: if any one is
// unverified nothing is deleted. Missing users are tolerated for retries.
export async function deleteVerifiedDemoAuthUsers(
  assignmentId: string,
  entries: readonly DemoAuthUserEntry[],
): Promise<DemoAuthDeletionResult> {
  const unique = new Map<string, DemoAuthUserEntry>();
  for (const entry of entries) {
    unique.set(`${entry.persona}:${entry.userId}`, entry);
  }
  const verified: DemoAuthUserEntry[] = [];
  const missing: string[] = [];
  const unverified: DemoAuthUserEntry[] = [];
  for (const entry of unique.values()) {
    const state = await verifyDemoAuthUser(assignmentId, entry);
    if (state === "verified") {
      verified.push(entry);
    } else if (state === "missing") {
      missing.push(entry.userId);
    } else {
      unverified.push(entry);
    }
  }
  if (unverified.length > 0) {
    return { deleted: [], missing, unverified };
  }
  const deleted: string[] = [];
  for (const entry of verified) {
    await deleteAuthUser(entry.userId);
    deleted.push(entry.userId);
  }
  return { deleted, missing, unverified: [] };
}
