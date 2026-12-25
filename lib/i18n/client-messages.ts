// D14: the root provider ships only the namespaces a client island in the
// current UI actually calls. Extend this list in the slice that adds the
// island; never ship the whole catalog to the browser.
export const CLIENT_MESSAGE_NAMESPACES = [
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

export function pickClientMessages(
  messages: Record<string, unknown>,
): Record<string, unknown> {
  return Object.fromEntries(
    CLIENT_MESSAGE_NAMESPACES.filter((name) => name in messages).map((name) => [
      name,
      messages[name],
    ]),
  );
}
