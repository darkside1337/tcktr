// Session-scoped composer drafts. sessionStorage carries a draft across the
// sign-in round trip in the same tab, but never outlives the tab and never
// leaks to another account on a shared browser: every key carries the viewer,
// organisation, ticket and visibility.

export const DRAFT_STORAGE_PREFIX = "tcktr:draft:v1";
export const PENDING_STORAGE_PREFIX = "tcktr:pending:v1";
export const CREATE_TICKET_STORAGE_PREFIX = "tcktr:create-ticket:v1";
export const CREATE_ORGANIZATION_STORAGE_PREFIX =
  "tcktr:create-organization:v1";
export const ORGANIZATION_SETTINGS_STORAGE_PREFIX =
  "tcktr:organization-settings:v1";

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

export type CreateTicketDraftScope = {
  viewerId: string;
  orgSlug: string;
};

export type SavedCreateTicketDraft = {
  subject: string;
  description: string;
  idempotencyKey: string;
  savedAt: string;
};

export type CreateOrganizationDraftScope = {
  viewerId: string;
};

export type SavedCreateOrganizationDraft = {
  name: string;
  slug: string;
  savedAt: string;
};

export type OrganizationSettingsDraftScope = {
  viewerId: string;
  organizationId: string;
};

export type SavedOrganizationSettingsDraft = {
  name: string;
  slug: string;
  savedAt: string;
};

// A send whose response may have been lost. `key` is the idempotency key the
// server saw and `bodyHash` identifies the exact normalised body sent with it,
// so a restored draft can reuse the key only when the body still matches.
export type PendingSend = {
  key: string;
  bodyHash: string;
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

function pendingKey(scope: DraftScope): string {
  return [
    PENDING_STORAGE_PREFIX,
    encodeURIComponent(scope.viewerId),
    encodeURIComponent(scope.orgSlug),
    encodeURIComponent(scope.ticketId),
    scope.visibility,
  ].join(":");
}

function createTicketKey(scope: CreateTicketDraftScope): string {
  return [
    CREATE_TICKET_STORAGE_PREFIX,
    encodeURIComponent(scope.viewerId),
    encodeURIComponent(scope.orgSlug),
  ].join(":");
}

function createOrganizationKey(scope: CreateOrganizationDraftScope): string {
  return [
    CREATE_ORGANIZATION_STORAGE_PREFIX,
    encodeURIComponent(scope.viewerId),
  ].join(":");
}

function organizationSettingsKey(
  scope: OrganizationSettingsDraftScope,
): string {
  return [
    ORGANIZATION_SETTINGS_STORAGE_PREFIX,
    encodeURIComponent(scope.viewerId),
    encodeURIComponent(scope.organizationId),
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

function parseCreateTicketDraft(raw: string): SavedCreateTicketDraft | null {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof value !== "object" || value === null) {
    return null;
  }
  const { subject, description, idempotencyKey, savedAt } = value as {
    subject?: unknown;
    description?: unknown;
    idempotencyKey?: unknown;
    savedAt?: unknown;
  };
  if (typeof subject !== "string" || typeof description !== "string") {
    return null;
  }
  if (subject.trim().length === 0 && description.trim().length === 0) {
    return null;
  }
  if (typeof idempotencyKey !== "string" || idempotencyKey.length === 0) {
    return null;
  }
  if (typeof savedAt !== "string" || !Number.isFinite(Date.parse(savedAt))) {
    return null;
  }
  return { subject, description, idempotencyKey, savedAt };
}

export function readCreateTicketDraft(
  scope: CreateTicketDraftScope,
): SavedCreateTicketDraft | null {
  const storage = sessionStorageOrNull();
  if (!storage) {
    return null;
  }

  const key = createTicketKey(scope);
  let raw: string | null;
  try {
    raw = storage.getItem(key);
  } catch {
    return null;
  }
  if (raw === null) {
    return null;
  }

  const draft = parseCreateTicketDraft(raw);
  if (!draft || Date.now() - Date.parse(draft.savedAt) > DRAFT_TTL_MS) {
    try {
      storage.removeItem(key);
    } catch {
      // A failing remove must not break the form either.
    }
    return null;
  }
  return draft;
}

export function writeCreateTicketDraft(
  scope: CreateTicketDraftScope,
  draft: { subject: string; description: string; idempotencyKey: string },
  savedAt: string = new Date().toISOString(),
): void {
  const storage = sessionStorageOrNull();
  if (!storage) {
    return;
  }

  const key = createTicketKey(scope);
  try {
    if (
      (draft.subject.trim().length === 0 &&
        draft.description.trim().length === 0) ||
      draft.idempotencyKey.length === 0
    ) {
      storage.removeItem(key);
      return;
    }
    storage.setItem(
      key,
      JSON.stringify({
        subject: draft.subject,
        description: draft.description,
        idempotencyKey: draft.idempotencyKey,
        savedAt,
      }),
    );
  } catch {
    // Storage can be full or disabled; losing a draft must never block a submit.
  }
}

export function clearCreateTicketDraft(scope: CreateTicketDraftScope): void {
  const storage = sessionStorageOrNull();
  if (!storage) {
    return;
  }
  try {
    storage.removeItem(createTicketKey(scope));
  } catch {
    // Nothing to recover: the next read simply finds no usable draft.
  }
}

function parseOrganizationDraft(
  raw: string,
): SavedCreateOrganizationDraft | null {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof value !== "object" || value === null) {
    return null;
  }
  const { name, slug, savedAt } = value as {
    name?: unknown;
    slug?: unknown;
    savedAt?: unknown;
  };
  if (typeof name !== "string" || typeof slug !== "string") {
    return null;
  }
  if (name.trim().length === 0 && slug.trim().length === 0) {
    return null;
  }
  if (typeof savedAt !== "string" || !Number.isFinite(Date.parse(savedAt))) {
    return null;
  }
  return { name, slug, savedAt };
}

export function readCreateOrganizationDraft(
  scope: CreateOrganizationDraftScope,
): SavedCreateOrganizationDraft | null {
  const storage = sessionStorageOrNull();
  if (!storage) {
    return null;
  }

  const key = createOrganizationKey(scope);
  let raw: string | null;
  try {
    raw = storage.getItem(key);
  } catch {
    return null;
  }
  if (raw === null) {
    return null;
  }

  const draft = parseOrganizationDraft(raw);
  if (!draft || Date.now() - Date.parse(draft.savedAt) > DRAFT_TTL_MS) {
    try {
      storage.removeItem(key);
    } catch {
      // A failing remove must not break the dialog either.
    }
    return null;
  }
  return draft;
}

export function writeCreateOrganizationDraft(
  scope: CreateOrganizationDraftScope,
  draft: { name: string; slug: string },
  savedAt: string = new Date().toISOString(),
): void {
  const storage = sessionStorageOrNull();
  if (!storage) {
    return;
  }

  const key = createOrganizationKey(scope);
  try {
    if (draft.name.trim().length === 0 && draft.slug.trim().length === 0) {
      storage.removeItem(key);
      return;
    }
    storage.setItem(
      key,
      JSON.stringify({ name: draft.name, slug: draft.slug, savedAt }),
    );
  } catch {
    // Storage can be full or disabled; losing a draft must never block a submit.
  }
}

export function clearCreateOrganizationDraft(
  scope: CreateOrganizationDraftScope,
): void {
  const storage = sessionStorageOrNull();
  if (!storage) {
    return;
  }
  try {
    storage.removeItem(createOrganizationKey(scope));
  } catch {
    // Nothing to recover: the next read simply finds no usable draft.
  }
}

export function readOrganizationSettingsDraft(
  scope: OrganizationSettingsDraftScope,
): SavedOrganizationSettingsDraft | null {
  const storage = sessionStorageOrNull();
  if (!storage) {
    return null;
  }

  const key = organizationSettingsKey(scope);
  let raw: string | null;
  try {
    raw = storage.getItem(key);
  } catch {
    return null;
  }
  if (raw === null) {
    return null;
  }

  const draft = parseOrganizationDraft(raw);
  if (!draft || Date.now() - Date.parse(draft.savedAt) > DRAFT_TTL_MS) {
    try {
      storage.removeItem(key);
    } catch {
      // A failing remove must not break the form either.
    }
    return null;
  }
  return draft;
}

export function writeOrganizationSettingsDraft(
  scope: OrganizationSettingsDraftScope,
  draft: { name: string; slug: string },
  savedAt: string = new Date().toISOString(),
): void {
  const storage = sessionStorageOrNull();
  if (!storage) {
    return;
  }

  const key = organizationSettingsKey(scope);
  try {
    if (draft.name.trim().length === 0 && draft.slug.trim().length === 0) {
      storage.removeItem(key);
      return;
    }
    storage.setItem(
      key,
      JSON.stringify({ name: draft.name, slug: draft.slug, savedAt }),
    );
  } catch {
    // Storage can be full or disabled; losing a draft must never block a submit.
  }
}

export function clearOrganizationSettingsDraft(
  scope: OrganizationSettingsDraftScope,
): void {
  const storage = sessionStorageOrNull();
  if (!storage) {
    return;
  }
  try {
    storage.removeItem(organizationSettingsKey(scope));
  } catch {
    // Nothing to recover: the next read simply finds no usable draft.
  }
}

// FNV-1a over code points, trimmed first: the server action receives
// z.string().trim(), so a draft that differs only in surrounding whitespace is
// the same payload and must keep the same idempotency key. Synchronous on
// purpose: it runs inside submit and change handlers, and this is only an
// equality check, never a security boundary.
export function hashBody(body: string): string {
  let hash = 0xcbf29ce484222325n;
  const prime = 0x100000001b3n;
  const mask = 0xffffffffffffffffn;
  for (const character of body.trim()) {
    hash ^= BigInt(character.codePointAt(0) ?? 0);
    hash = (hash * prime) & mask;
  }
  return hash.toString(16).padStart(16, "0");
}

function parsePending(raw: string): PendingSend | null {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof value !== "object" || value === null) {
    return null;
  }
  const { key, bodyHash, savedAt } = value as {
    key?: unknown;
    bodyHash?: unknown;
    savedAt?: unknown;
  };
  if (typeof key !== "string" || key.length === 0) {
    return null;
  }
  if (typeof bodyHash !== "string" || bodyHash.length === 0) {
    return null;
  }
  if (typeof savedAt !== "string" || !Number.isFinite(Date.parse(savedAt))) {
    return null;
  }
  return { key, bodyHash, savedAt };
}

export function readPendingSend(scope: DraftScope): PendingSend | null {
  const storage = sessionStorageOrNull();
  if (!storage) {
    return null;
  }

  const key = pendingKey(scope);
  let raw: string | null;
  try {
    raw = storage.getItem(key);
  } catch {
    return null;
  }
  if (raw === null) {
    return null;
  }

  const pending = parsePending(raw);
  if (!pending || Date.now() - Date.parse(pending.savedAt) > DRAFT_TTL_MS) {
    try {
      storage.removeItem(key);
    } catch {
      // A failing remove must not break the composer either.
    }
    return null;
  }
  return pending;
}

export function writePendingSend(
  scope: DraftScope,
  pending: { key: string; bodyHash: string },
  savedAt: string = new Date().toISOString(),
): void {
  const storage = sessionStorageOrNull();
  if (!storage) {
    return;
  }
  try {
    storage.setItem(
      pendingKey(scope),
      JSON.stringify({
        key: pending.key,
        bodyHash: pending.bodyHash,
        savedAt,
      }),
    );
  } catch {
    // Storage can be full or disabled; losing the record only costs a
    // duplicate on retry, never the send itself.
  }
}

export function clearPendingSend(scope: DraftScope): void {
  const storage = sessionStorageOrNull();
  if (!storage) {
    return;
  }
  try {
    storage.removeItem(pendingKey(scope));
  } catch {
    // Nothing to recover: the next read simply finds no usable record.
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
      if (
        key?.startsWith(`${DRAFT_STORAGE_PREFIX}:`) ||
        key?.startsWith(`${PENDING_STORAGE_PREFIX}:`) ||
        key?.startsWith(`${CREATE_TICKET_STORAGE_PREFIX}:`) ||
        key?.startsWith(`${CREATE_ORGANIZATION_STORAGE_PREFIX}:`) ||
        key?.startsWith(`${ORGANIZATION_SETTINGS_STORAGE_PREFIX}:`)
      ) {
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
