import type { Page, Route } from "@playwright/test";
import {
  DRAFT_STORAGE_PREFIX,
  PENDING_STORAGE_PREFIX,
} from "@/lib/drafts/session-drafts";

// Mirrors the lost-response mechanism in conversation.spec.ts: the reply POST
// reaches the server (so the message really commits) but the client receives a
// 500, leaving the draft and its pending idempotency key in sessionStorage.
export async function loseReplyResponse(page: Page, ticketPath: string) {
  let sentKey = "";
  const pattern = `**${ticketPath}`;
  const handler = async (route: Route) => {
    const request = route.request();
    if (request.method() !== "POST" || !request.headers()["next-action"]) {
      await route.continue();
      return;
    }
    const body = request.postData() ?? "";
    sentKey =
      /idempotencyKey[^\r\n]*[\s\S]{0,200}?([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i.exec(
        body,
      )?.[1] ?? "";
    await route.fetch();
    await route.fulfill({
      status: 500,
      contentType: "text/plain",
      body: "forced lost response",
    });
  };
  await page.route(pattern, handler);
  return {
    sentKey: () => sentKey,
    stop: () => page.unroute(pattern, handler),
  };
}

export type ComposerStorage = {
  draft: Record<string, string>;
  pending: Record<string, string>;
};

// The exact persisted draft and pending entries, key and value, so a test can
// prove a locale switch neither drops nor rewrites them.
export function readComposerStorage(page: Page): Promise<ComposerStorage> {
  return page.evaluate(
    ({ draftPrefix, pendingPrefix }) => {
      const collect = (prefix: string) => {
        const entries: Record<string, string> = {};
        for (let index = 0; index < sessionStorage.length; index += 1) {
          const key = sessionStorage.key(index);
          if (key?.startsWith(`${prefix}:`)) {
            entries[key] = sessionStorage.getItem(key) ?? "";
          }
        }
        return entries;
      };
      return {
        draft: collect(draftPrefix),
        pending: collect(pendingPrefix),
      };
    },
    {
      draftPrefix: DRAFT_STORAGE_PREFIX,
      pendingPrefix: PENDING_STORAGE_PREFIX,
    },
  );
}
