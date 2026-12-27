import "server-only";
import { randomBytes } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { deleteAuthUser } from "@/lib/auth/admin";
import { getSupabaseUrl } from "@/lib/auth/env";
import { CronBudgetExceededError, type CronMeter } from "@/lib/cron/meter";
import {
  DEMO_PEOPLE,
  DEMO_PERSONAS,
  type DemoPersonaKey,
} from "@/features/demo/domain";

export type DemoAuthUser = {
  id: string;
  email: string;
};

const LIST_PAGE_SIZE = 1000;
const LIST_MAX_PAGES = 1000;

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
    user_metadata: { full_name: DEMO_PEOPLE[input.persona].name },
  });
  if (error || !data.user) {
    throw new Error("Could not create a demo auth user");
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

export type FindDemoAuthUsersOptions = {
  meter?: CronMeter;
  deadlineAt?: number;
  now?: () => number;
  firstPageReserved?: boolean;
};

function budgetErrorFor(meter: CronMeter): CronBudgetExceededError {
  const reason = meter.snapshot().stopReason;
  return new CronBudgetExceededError(
    reason === "deadline" || reason === "items" ? reason : "external_calls",
  );
}

export async function findDemoAuthUsersForAssignment(
  assignmentId: string,
  options: FindDemoAuthUsersOptions = {},
): Promise<DemoAuthUser[]> {
  const admin = demoAdminClient();
  const found: DemoAuthUser[] = [];
  const meter = options.meter;
  const now = options.now ?? meter?.now ?? Date.now;
  const deadlineAt =
    options.deadlineAt ?? meter?.deadlineAt ?? Number.POSITIVE_INFINITY;
  for (let page = 1; page <= LIST_MAX_PAGES; page += 1) {
    if (meter?.isExpired() || now() >= deadlineAt) {
      meter?.stop("deadline");
      throw new CronBudgetExceededError("deadline");
    }
    const firstReserved = page === 1 && options.firstPageReserved === true;
    if (!firstReserved && meter && !meter.tryExternalCall()) {
      throw budgetErrorFor(meter);
    }
    const { data, error } = await admin.auth.admin.listUsers({
      page,
      perPage: LIST_PAGE_SIZE,
    });
    if (error) {
      throw new Error("Could not list demo auth users");
    }
    const users = data.users ?? [];
    for (const user of users) {
      if (
        user.email &&
        isDemoPersonaEmailForAssignment(user.email, assignmentId)
      ) {
        found.push({ id: user.id, email: user.email });
      }
    }
    if (users.length < LIST_PAGE_SIZE) break;
  }
  return found;
}

export async function deleteDemoAuthUsersByIds(
  ids: readonly string[],
): Promise<void> {
  const unique = [...new Set(ids)];
  const failures: unknown[] = [];
  for (const id of unique) {
    try {
      await deleteAuthUser(id);
    } catch (error) {
      failures.push(error);
    }
  }
  if (failures.length > 0) {
    throw new Error("Could not delete one or more demo auth users");
  }
}
