// Session-scoped composer drafts. sessionStorage carries a draft across the
// sign-in round trip in the same tab, but never outlives the tab and never
// leaks to another account on a shared browser: every key carries the viewer,
// organisation, ticket and visibility.

export const DRAFT_STORAGE_PREFIX = "tcktr:draft:v1";

const DRAFT_TTL_MS = 24 * 60 * 60 * 1000;

export type DraftVisibility = "public" | "internal";

export type DraftScope = {
  viewerId: string;
  orgSlug: string;
  ticketId: string;
  visibility: DraftVisibility;
};

export type SavedDraft = {
  body: string;
  savedAt: string;
};

function draftKey(scope: DraftScope): string {
  return [
    DRAFT_STORAGE_PREFIX,
    encodeURIComponent(scope.viewerId),
    encodeURIComponent(scope.orgSlug),
    encodeURIComponent(scope.ticketId),
    scope.visibility,
  ].join(":");
}

// Accessing window.sessionStorage itself can throw when storage is disabled,
// so even the lookup is guarded. Server rendering has no window at all.
function sessionStorageOrNull(): Storage | null {
  if (typeof window === "undefined") {
    return null;
  }
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

function parseDraft(raw: string): SavedDraft | null {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof value !== "object" || value === null) {
    return null;
  }
  const { body, savedAt } = value as { body?: unknown; savedAt?: unknown };
  if (typeof body !== "string" || body.trim().length === 0) {
    return null;
  }
  if (typeof savedAt !== "string" || !Number.isFinite(Date.parse(savedAt))) {
    return null;
  }
  return { body, savedAt };
}

export function readDraft(scope: DraftScope): SavedDraft | null {
  const storage = sessionStorageOrNull();
  if (!storage) {
    return null;
  }

  const key = draftKey(scope);
  let raw: string | null;
  try {
    raw = storage.getItem(key);
  } catch {
    return null;
  }
  if (raw === null) {
    return null;
  }

  const draft = parseDraft(raw);
  if (!draft || Date.now() - Date.parse(draft.savedAt) > DRAFT_TTL_MS) {
    try {
      storage.removeItem(key);
    } catch {
      // A failing remove must not break the composer either.
    }
    return null;
  }
  return draft;
}

export function writeDraft(
  scope: DraftScope,
  body: string,
  savedAt: string = new Date().toISOString(),
): void {
  const storage = sessionStorageOrNull();
  if (!storage) {
    return;
  }

  const key = draftKey(scope);
  try {
    if (body.trim().length === 0) {
      storage.removeItem(key);
      return;
    }
    storage.setItem(key, JSON.stringify({ body, savedAt }));
  } catch {
    // Storage can be full or disabled; losing a draft must never block a send.
  }
}

export function clearDraft(scope: DraftScope): void {
  const storage = sessionStorageOrNull();
  if (!storage) {
    return;
  }
  try {
    storage.removeItem(draftKey(scope));
  } catch {
    // Nothing to recover: the next read simply finds no usable draft.
  }
}

export function clearAllDrafts(): void {
  const storage = sessionStorageOrNull();
  if (!storage) {
    return;
  }
  try {
    const keys: string[] = [];
    for (let index = 0; index < storage.length; index += 1) {
      const key = storage.key(index);
      if (key?.startsWith(`${DRAFT_STORAGE_PREFIX}:`)) {
        keys.push(key);
      }
    }
    for (const key of keys) {
      storage.removeItem(key);
    }
  } catch {
    // Sign-out still proceeds: a browser that hides storage keeps its own data.
  }
}
