export const PARITY_NAMESPACES = [
  "Common",
  "Auth",
  "InviteAcceptance",
  "Notifications",
  "Organizations",
  "Attachments",
  "Tickets",
  "Conversations",
  "Account",
  "Dashboard",
  "Members",
  "Invitations",
  "Audit",
  "Demo",
] as const;

// Whole-namespace exemptions only. Remove when the slice lands.
export const PARITY_EXEMPT: Record<string, string> = {};
