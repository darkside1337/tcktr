// Browser-safe: no server imports, Node, DB or environment reads. The locked
// showcase contract from docs/plans/portfolio-showcase.md §8.2.

export const DEMO_PERSONAS = ["customer", "agent", "owner"] as const;

export type DemoPersonaKey = (typeof DEMO_PERSONAS)[number];

export const DEMO_PEOPLE = {
  customer: { name: "Maya Chen", initials: "MC", label: "Customer" },
  agent: { name: "Jordan Blake", initials: "JB", label: "Agent" },
  owner: { name: "Paul Novak", initials: "PN", label: "Owner" },
} as const satisfies Readonly<
  Record<
    DemoPersonaKey,
    { readonly name: string; readonly initials: string; readonly label: string }
  >
>;

export const DEMO_ORGANISATION = {
  name: "Harbour Supply",
  slug: "harbour-supply",
} as const;

export const DEMO_MISSION_TICKET = {
  number: 1046,
  subject: "Refund missing from February invoice",
} as const;

export const DEMO_LIMITS = {
  idleTtlSeconds: 900,
  absoluteTtlSeconds: 3600,
  globalActiveCap: 8,
  perIpIssuanceLimit: 10,
  perIpIssuanceWindowSeconds: 3600,
} as const;

export type DemoAssignmentState =
  "provisioning" | "active" | "purging" | "purged";

export type DemoAssignmentSummary = {
  readonly assignmentId: string;
  readonly organizationId: string;
  readonly organizationSlug: string;
  readonly personaUserIds: Readonly<Record<DemoPersonaKey, string>>;
  /** ISO 8601 idle-expiry timestamp. */
  readonly idleExpiresAt: string;
  /** ISO 8601 absolute-expiry timestamp. */
  readonly expiresAt: string;
};

export function demoWorkspacePath(orgSlug: string, path = ""): string {
  return `/demo/o/${orgSlug}${path}`;
}

export function demoLandingPath(persona: DemoPersonaKey, slug: string): string {
  return persona === "customer"
    ? demoWorkspacePath(slug, "/tickets")
    : demoWorkspacePath(slug);
}

export function demoMissionTicketPath(orgSlug: string): string {
  return demoWorkspacePath(orgSlug, `/tickets/${DEMO_MISSION_TICKET.number}`);
}
