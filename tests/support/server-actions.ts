import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "@playwright/test";

type ServerReference = { filename?: string };
type ServerReferenceManifest = { node: Record<string, ServerReference> };

const NOTIFICATION_ACTIONS = "features/notifications/actions.ts";

let notificationActionIds: Set<string> | undefined;

// The bell's read-only refresh is a Server Action POST too. Counting every
// next-action request would charge a ticket mutation for a notification read,
// so the notifications module's action ids are resolved from the dev build's
// manifest and ignored. Nothing is ignored by URL or timing: an id that is not
// in that module still counts.
function ignoredActionIds(): Set<string> {
  if (notificationActionIds) {
    return notificationActionIds;
  }
  const manifest = JSON.parse(
    readFileSync(
      join(process.cwd(), ".next/dev/server/server-reference-manifest.json"),
      "utf8",
    ),
  ) as ServerReferenceManifest;
  notificationActionIds = new Set(
    Object.entries(manifest.node)
      .filter(([, reference]) => reference.filename === NOTIFICATION_ACTIONS)
      .map(([id]) => id),
  );
  return notificationActionIds;
}

// Records the URL of every Server Action write on the page except the bell's
// reads, so "commits once" and "Escape writes nothing" stay exact counts.
export function trackTicketWrites(page: Page): string[] {
  const writes: string[] = [];
  page.on("request", (posted) => {
    const action = posted.headers()["next-action"];
    if (
      posted.method() === "POST" &&
      action &&
      !ignoredActionIds().has(action)
    ) {
      writes.push(posted.url());
    }
  });
  return writes;
}
