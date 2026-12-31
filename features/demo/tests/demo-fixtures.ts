import { createDemoAuthUser } from "@/features/demo/server/auth-users";
import { registerDemoPersonaIdentity } from "@/features/demo/server/assignments";
import type { DemoPersonaKey } from "@/features/demo/domain";
export async function createMarkedDemoPersona(input: {
  run: { trackAuthUser(id: string): void };
  assignmentId: string;
  persona: DemoPersonaKey;
}): Promise<{ id: string; email: string }> {
  const user = await createDemoAuthUser({
    assignmentId: input.assignmentId,
    persona: input.persona,
  });
  input.run.trackAuthUser(user.id);
  await registerDemoPersonaIdentity({
    assignmentId: input.assignmentId,
    persona: input.persona,
    userId: user.id,
  });
  return user;
}

import { createHash, randomUUID } from "node:crypto";
import type pg from "pg";
import {
  claimDemoSlot,
  seedAndActivateDemoAssignment,
} from "@/features/demo/server/assignments";

// Tests seed pre-existing demo attachment/avatar rows directly to emulate
// legacy data or in-flight uploads; the production triggers reject new demo
// writes even from trusted/null-claims connections.
export async function withDemoFixtureTriggersDisabled<T>(
  postgres: pg.Client,
  fn: () => Promise<T>,
): Promise<T> {
  await postgres.query(
    "alter table public.message_attachments disable trigger message_attachments_enforce_demo_upload",
  );
  await postgres.query(
    "alter table public.profiles disable trigger profiles_enforce_demo_avatar",
  );
  try {
    return await fn();
  } finally {
    await postgres.query(
      "alter table public.message_attachments enable trigger message_attachments_enforce_demo_upload",
    );
    await postgres.query(
      "alter table public.profiles enable trigger profiles_enforce_demo_avatar",
    );
  }
}

export function freshDemoHashes() {
  const hash = (value: string) =>
    createHash("sha256").update(value).digest("hex");
  return {
    tokenHash: hash(`token:${randomUUID()}`),
    ipHash: hash(`ip:${randomUUID()}`),
  };
}

export async function seedActiveDemoAssignment(
  run: { trackAuthUser(id: string): void; trackOrganization(id: string): void },
  label = "demo",
) {
  const hashes = freshDemoHashes();
  const claimed = await claimDemoSlot(hashes);
  const customer = await createMarkedDemoPersona({
    run,
    assignmentId: claimed.assignmentId,
    persona: "customer",
  });
  const agent = await createMarkedDemoPersona({
    run,
    assignmentId: claimed.assignmentId,
    persona: "agent",
  });
  const owner = await createMarkedDemoPersona({
    run,
    assignmentId: claimed.assignmentId,
    persona: "owner",
  });
  const activation = await seedAndActivateDemoAssignment({
    assignmentId: claimed.assignmentId,
    personaUserIds: {
      customer: customer.id,
      agent: agent.id,
      owner: owner.id,
    },
  });
  run.trackOrganization(activation.organizationId);
  return {
    ...hashes,
    ...claimed,
    ...activation,
    customer,
    agent,
    owner,
    label,
  };
}
