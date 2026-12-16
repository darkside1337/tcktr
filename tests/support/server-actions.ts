import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "@playwright/test";

type ServerReference = { filename?: string; exportedName?: string };
type ServerReferenceManifest = { node: Record<string, ServerReference> };

// Positive allowlist of the Server Actions that mutate a ticket. Everything
// else (notably the notification bell's read-only refresh and mark-read
// mutations) is not a ticket write and must never be counted.
const TICKET_WRITE_ACTIONS = new Set([
  "features/tickets/actions.ts#createTicketAction",
  "features/tickets/actions.ts#assignTicketAction",
  "features/tickets/actions.ts#updateTicketAction",
  "features/conversations/actions.ts#replyAction",
]);

let ticketActionIds: Set<string> | undefined;

// Resolve the allowlisted action ids from the dev build's manifest. The
// manifest is written incrementally by `next dev`, so a missing file or an
// empty match means the check would silently count nothing; fail loudly.
function allowlistedActionIds(): Set<string> {
  if (ticketActionIds) {
    return ticketActionIds;
  }
  const manifestPath = join(
    process.cwd(),
    ".next/dev/server/server-reference-manifest.json",
  );
  let raw: string;
  try {
    raw = readFileSync(manifestPath, "utf8");
  } catch (error) {
    throw new Error(
      `Ticket write tracking needs the next dev server-reference manifest at ${manifestPath}; start the app with \`next dev\` and let the ticket route compile. (${error instanceof Error ? error.message : String(error)})`,
    );
  }
  const manifest = JSON.parse(raw) as ServerReferenceManifest;
  const ids = new Set(
    Object.entries(manifest.node)
      .filter(([, reference]) => {
        const key = `${reference.filename ?? ""}#${reference.exportedName ?? ""}`;
        return TICKET_WRITE_ACTIONS.has(key);
      })
      .map(([id]) => id),
  );
  if (ids.size === 0) {
    throw new Error(
      `No ticket write action ids resolved from ${manifestPath}; expected one of ${[...TICKET_WRITE_ACTIONS].join(", ")}. The manifest may be stale or the ticket route not yet compiled.`,
    );
  }
  ticketActionIds = ids;
  return ticketActionIds;
}

// Records the URL of every allowlisted ticket-write Server Action POST so
// "commits once" and "Escape writes nothing" stay exact counts.
export function trackTicketWrites(page: Page): string[] {
  const writes: string[] = [];
  page.on("request", (posted) => {
    const action = posted.headers()["next-action"];
    if (
      posted.method() === "POST" &&
      action &&
      allowlistedActionIds().has(action)
    ) {
      writes.push(posted.url());
    }
  });
  return writes;
}
