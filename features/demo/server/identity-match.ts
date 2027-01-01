import type { ActiveDemoIdentity } from "@/lib/auth/identity";
import type { DemoResolvedAssignment } from "./assignments";

// The only place that compares an active demo identity with the resolved
// assignment and the caller's user id. Callers only pass active identities.
export function demoIdentityMatchesAssignment(
  identity: ActiveDemoIdentity,
  resolved: DemoResolvedAssignment,
  userId: string,
): boolean {
  return (
    identity.assignmentId === resolved.assignmentId &&
    identity.organizationId === resolved.organizationId &&
    identity.organizationSlug === resolved.organizationSlug &&
    resolved.personaUserIds[identity.persona] === userId
  );
}
