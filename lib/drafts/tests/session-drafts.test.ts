import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearAllDrafts,
  clearCreateOrganizationDraft,
  clearCreateTicketDraft,
  clearDraft,
  clearOrganizationSettingsDraft,
  clearPendingSend,
  CREATE_ORGANIZATION_STORAGE_PREFIX,
  CREATE_TICKET_STORAGE_PREFIX,
  DRAFT_STORAGE_PREFIX,
  hashBody,
  ORGANIZATION_SETTINGS_STORAGE_PREFIX,
  PENDING_STORAGE_PREFIX,
  readCreateOrganizationDraft,
  readCreateTicketDraft,
  readDraft,
  readOrganizationSettingsDraft,
  readPendingSend,
  writeCreateOrganizationDraft,
  writeCreateTicketDraft,
  writeDraft,
  writeOrganizationSettingsDraft,
  writePendingSend,
  type CreateOrganizationDraftScope,
  type CreateTicketDraftScope,
  type DraftScope,
  type OrganizationSettingsDraftScope,
} from "@/lib/drafts/session-drafts";

class MemoryStorage implements Storage {
  private items = new Map<string, string>();

  get length() {
    return this.items.size;
  }

  clear() {
    this.items.clear();
  }

  getItem(key: string) {
    return this.items.get(key) ?? null;
  }

  key(index: number) {
    return [...this.items.keys()][index] ?? null;
  }

  removeItem(key: string) {
    this.items.delete(key);
  }

  setItem(key: string, value: string) {
    this.items.set(key, value);
  }
}

const BASE_SCOPE: DraftScope = {
  viewerId: "90000000-0000-4000-8000-000000000001",
  orgSlug: "acme",
  ticketId: "10000000-0000-4000-8000-000000000001",
  visibility: "public",
};

function scope(overrides: Partial<DraftScope> = {}): DraftScope {
  return { ...BASE_SCOPE, ...overrides };
}

let storage: MemoryStorage;

beforeEach(() => {
  storage = new MemoryStorage();
  vi.stubGlobal("window", { sessionStorage: storage });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("session drafts", () => {
  it("round-trips a draft and separates every part of the scope", () => {
    writeDraft(scope(), "Draft body");

    expect(readDraft(scope())?.body).toBe("Draft body");
    expect(readDraft(scope({ viewerId: "another-viewer" }))).toBeNull();
    expect(readDraft(scope({ orgSlug: "other-org" }))).toBeNull();
    expect(readDraft(scope({ ticketId: "another-ticket" }))).toBeNull();
    expect(readDraft(scope({ visibility: "internal" }))).toBeNull();
  });

  it("writes the viewer, organisation, ticket and visibility into the key", () => {
    writeDraft(scope({ visibility: "internal" }), "Draft body");

    const key = storage.key(0) ?? "";
    expect(key).toContain(BASE_SCOPE.viewerId);
    expect(key).toContain(BASE_SCOPE.orgSlug);
    expect(key).toContain(BASE_SCOPE.ticketId);
    expect(key).toContain("internal");
  });

  it("keeps locale out of draft and pending keys", () => {
    writeDraft(scope(), "Draft body");
    writePendingSend(scope(), {
      key: "pending-key",
      bodyHash: hashBody("Draft body"),
    });

    const segment = (prefix: string) =>
      [
        prefix,
        encodeURIComponent(BASE_SCOPE.viewerId),
        encodeURIComponent(BASE_SCOPE.orgSlug),
        encodeURIComponent(BASE_SCOPE.ticketId),
        BASE_SCOPE.visibility,
      ].join(":");

    // A full locale switch reloads the document, so these keys must be the
    // same in every locale: exact format, no locale segment.
    expect(storage.key(0)).toBe(segment(DRAFT_STORAGE_PREFIX));
    expect(storage.key(1)).toBe(segment(PENDING_STORAGE_PREFIX));
    for (const key of [storage.key(0), storage.key(1)]) {
      expect(key).not.toContain("locale");
      expect(key).not.toMatch(/:(en|ar)(?::|$)/);
    }
  });

  it("removes the entry when the body becomes empty", () => {
    writeDraft(scope(), "Draft body");
    expect(storage.length).toBe(1);

    writeDraft(scope(), "");

    expect(storage.length).toBe(0);
    expect(readDraft(scope())).toBeNull();
  });

  it("treats a whitespace-only body as empty", () => {
    writeDraft(scope(), "   \n ");

    expect(storage.length).toBe(0);
  });

  it("returns null and deletes an expired draft", () => {
    const savedAt = new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString();
    writeDraft(scope(), "Old draft", savedAt);

    expect(readDraft(scope())).toBeNull();
    expect(storage.length).toBe(0);
  });

  it("keeps a draft inside the 24 hour window", () => {
    const savedAt = new Date(Date.now() - 23 * 60 * 60 * 1000).toISOString();
    writeDraft(scope(), "Recent draft", savedAt);

    expect(readDraft(scope())?.body).toBe("Recent draft");
  });

  it("returns null for malformed JSON or an invalid shape", () => {
    writeDraft(scope(), "Draft body");
    const key = storage.key(0) ?? "";

    storage.setItem(key, "not-json");
    expect(readDraft(scope())).toBeNull();

    storage.setItem(key, JSON.stringify({ body: "No timestamp" }));
    expect(readDraft(scope())).toBeNull();

    storage.setItem(
      key,
      JSON.stringify({ body: "", savedAt: new Date().toISOString() }),
    );
    expect(readDraft(scope())).toBeNull();

    storage.setItem(
      key,
      JSON.stringify({ body: "Bad timestamp", savedAt: "not-a-date" }),
    );
    expect(readDraft(scope())).toBeNull();
  });

  it("never throws when storage access throws", () => {
    const throwing = {
      get length(): number {
        throw new Error("storage disabled");
      },
      getItem() {
        throw new Error("storage disabled");
      },
      setItem() {
        throw new Error("storage disabled");
      },
      removeItem() {
        throw new Error("storage disabled");
      },
      key() {
        throw new Error("storage disabled");
      },
      clear() {
        throw new Error("storage disabled");
      },
    } as unknown as Storage;
    vi.stubGlobal("window", { sessionStorage: throwing });

    expect(readDraft(scope())).toBeNull();
    expect(() => writeDraft(scope(), "Draft body")).not.toThrow();
    expect(() => clearDraft(scope())).not.toThrow();
    expect(() => clearAllDrafts()).not.toThrow();
  });

  it("is a no-op during server rendering", () => {
    vi.stubGlobal("window", undefined);

    expect(readDraft(scope())).toBeNull();
    expect(() => writeDraft(scope(), "Draft body")).not.toThrow();
    expect(() => clearDraft(scope())).not.toThrow();
    expect(() => clearAllDrafts()).not.toThrow();
  });

  it("clears one draft without touching the other visibility", () => {
    writeDraft(scope({ visibility: "public" }), "Public draft");
    writeDraft(scope({ visibility: "internal" }), "Internal draft");

    clearDraft(scope({ visibility: "public" }));

    expect(readDraft(scope({ visibility: "public" }))).toBeNull();
    expect(readDraft(scope({ visibility: "internal" }))?.body).toBe(
      "Internal draft",
    );
  });

  it("clears every draft but leaves unrelated storage keys", () => {
    writeDraft(scope({ visibility: "public" }), "Public draft");
    writeDraft(
      scope({ viewerId: "another-viewer", visibility: "internal" }),
      "Another viewer's draft",
    );
    storage.setItem("tcktr:other", "keep");
    storage.setItem("unrelated", "keep");

    clearAllDrafts();

    expect(storage.getItem("tcktr:other")).toBe("keep");
    expect(storage.getItem("unrelated")).toBe("keep");
    expect(
      [...Array(storage.length).keys()].map((i) => storage.key(i)),
    ).toEqual(["tcktr:other", "unrelated"]);
  });
});

const PENDING = {
  key: "11111111-1111-4111-8111-111111111111",
  bodyHash: hashBody("Pending body"),
};

describe("pending sends", () => {
  it("round-trips a pending send and separates every part of the scope", () => {
    writePendingSend(scope(), PENDING);

    expect(readPendingSend(scope())).toMatchObject(PENDING);
    expect(readPendingSend(scope({ viewerId: "another-viewer" }))).toBeNull();
    expect(readPendingSend(scope({ orgSlug: "other-org" }))).toBeNull();
    expect(readPendingSend(scope({ ticketId: "another-ticket" }))).toBeNull();
    expect(readPendingSend(scope({ visibility: "internal" }))).toBeNull();
  });

  it("returns null and deletes an expired pending send", () => {
    const savedAt = new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString();
    writePendingSend(scope(), PENDING, savedAt);

    expect(readPendingSend(scope())).toBeNull();
    expect(storage.length).toBe(0);
  });

  it("keeps a pending send inside the 24 hour window", () => {
    const savedAt = new Date(Date.now() - 23 * 60 * 60 * 1000).toISOString();
    writePendingSend(scope(), PENDING, savedAt);

    expect(readPendingSend(scope())?.key).toBe(PENDING.key);
  });

  it("returns null for malformed JSON or an invalid shape", () => {
    writePendingSend(scope(), PENDING);
    const key = storage.key(0) ?? "";

    storage.setItem(key, "not-json");
    expect(readPendingSend(scope())).toBeNull();

    storage.setItem(key, JSON.stringify({ bodyHash: PENDING.bodyHash }));
    expect(readPendingSend(scope())).toBeNull();

    storage.setItem(key, JSON.stringify({ key: PENDING.key }));
    expect(readPendingSend(scope())).toBeNull();

    storage.setItem(
      key,
      JSON.stringify({
        ...PENDING,
        key: "",
        savedAt: new Date().toISOString(),
      }),
    );
    expect(readPendingSend(scope())).toBeNull();

    storage.setItem(key, JSON.stringify({ ...PENDING, savedAt: "not-a-date" }));
    expect(readPendingSend(scope())).toBeNull();

    storage.setItem(
      key,
      JSON.stringify({ ...PENDING, savedAt: new Date().toISOString() }),
    );
    expect(readPendingSend(scope())?.key).toBe(PENDING.key);
  });

  it("never throws when storage access throws", () => {
    const throwing = {
      get length(): number {
        throw new Error("storage disabled");
      },
      getItem() {
        throw new Error("storage disabled");
      },
      setItem() {
        throw new Error("storage disabled");
      },
      removeItem() {
        throw new Error("storage disabled");
      },
      key() {
        throw new Error("storage disabled");
      },
      clear() {
        throw new Error("storage disabled");
      },
    } as unknown as Storage;
    vi.stubGlobal("window", { sessionStorage: throwing });

    expect(readPendingSend(scope())).toBeNull();
    expect(() => writePendingSend(scope(), PENDING)).not.toThrow();
    expect(() => clearPendingSend(scope())).not.toThrow();
  });

  it("is a no-op during server rendering", () => {
    vi.stubGlobal("window", undefined);

    expect(readPendingSend(scope())).toBeNull();
    expect(() => writePendingSend(scope(), PENDING)).not.toThrow();
    expect(() => clearPendingSend(scope())).not.toThrow();
  });

  it("clears one pending send without touching its draft or the other visibility", () => {
    writeDraft(scope({ visibility: "public" }), "Public draft");
    writeDraft(scope({ visibility: "internal" }), "Internal draft");
    writePendingSend(scope({ visibility: "public" }), PENDING);
    writePendingSend(scope({ visibility: "internal" }), {
      key: "22222222-2222-4222-8222-222222222222",
      bodyHash: hashBody("Internal body"),
    });

    clearPendingSend(scope({ visibility: "public" }));

    expect(readPendingSend(scope({ visibility: "public" }))).toBeNull();
    expect(readPendingSend(scope({ visibility: "internal" }))?.key).toBe(
      "22222222-2222-4222-8222-222222222222",
    );
    expect(readDraft(scope({ visibility: "public" }))?.body).toBe(
      "Public draft",
    );
    expect(readDraft(scope({ visibility: "internal" }))?.body).toBe(
      "Internal draft",
    );
  });

  it("clears drafts and pending sends together but leaves unrelated keys", () => {
    writeDraft(scope({ visibility: "public" }), "Public draft");
    writePendingSend(scope({ visibility: "internal" }), PENDING);
    storage.setItem("tcktr:other", "keep");
    storage.setItem("unrelated", "keep");

    clearAllDrafts();

    expect(readDraft(scope({ visibility: "public" }))).toBeNull();
    expect(readPendingSend(scope({ visibility: "internal" }))).toBeNull();
    expect(storage.getItem("tcktr:other")).toBe("keep");
    expect(storage.getItem("unrelated")).toBe("keep");
  });
});

describe("hashBody", () => {
  it("treats leading and trailing whitespace as the same body", () => {
    expect(hashBody("  Hello world\n")).toBe(hashBody("Hello world"));
    expect(hashBody("\tHello world  ")).toBe(hashBody("Hello world"));
  });

  it("differs when the content differs", () => {
    expect(hashBody("Hello")).not.toBe(hashBody("Hello!"));
    expect(hashBody("Hello world")).not.toBe(hashBody("Hello  world"));
    expect(hashBody("abc")).not.toBe(hashBody("acb"));
  });

  it("is stable for code points outside the BMP", () => {
    expect(hashBody("😀")).toBe(hashBody("😀"));
    expect(hashBody("😀")).not.toBe(hashBody("😁"));
  });
});

const CREATE_TICKET_SCOPE: CreateTicketDraftScope = {
  viewerId: "90000000-0000-4000-8000-000000000001",
  orgSlug: "acme",
};

const CREATE_TICKET_DRAFT = {
  subject: "Cannot export my report",
  description: "The export button does nothing.",
  idempotencyKey: "11111111-1111-4111-8111-111111111111",
};

function createTicketScope(
  overrides: Partial<CreateTicketDraftScope> = {},
): CreateTicketDraftScope {
  return { ...CREATE_TICKET_SCOPE, ...overrides };
}

describe("create ticket draft", () => {
  it("round-trips the allowlisted fields and separates viewer and organisation", () => {
    writeCreateTicketDraft(createTicketScope(), CREATE_TICKET_DRAFT);

    expect(readCreateTicketDraft(createTicketScope())).toMatchObject(
      CREATE_TICKET_DRAFT,
    );
    expect(
      readCreateTicketDraft(createTicketScope({ viewerId: "another-viewer" })),
    ).toBeNull();
    expect(
      readCreateTicketDraft(createTicketScope({ orgSlug: "other-org" })),
    ).toBeNull();
  });

  it("writes only viewer and organisation into the key and allowlisted fields into the value", () => {
    const draftWithExtra = { ...CREATE_TICKET_DRAFT, extra: "must-not-store" };
    writeCreateTicketDraft(createTicketScope(), draftWithExtra);

    const key = storage.key(0) ?? "";
    expect(key).toBe(
      [
        CREATE_TICKET_STORAGE_PREFIX,
        encodeURIComponent(CREATE_TICKET_SCOPE.viewerId),
        encodeURIComponent(CREATE_TICKET_SCOPE.orgSlug),
      ].join(":"),
    );
    const stored = JSON.parse(storage.getItem(key) ?? "{}");
    expect(Object.keys(stored).sort()).toEqual([
      "description",
      "idempotencyKey",
      "savedAt",
      "subject",
    ]);
  });

  it("ignores unknown fields when reading a stored draft", () => {
    writeCreateTicketDraft(createTicketScope(), CREATE_TICKET_DRAFT);
    const key = storage.key(0) ?? "";
    const stored = JSON.parse(storage.getItem(key) ?? "{}");
    storage.setItem(key, JSON.stringify({ ...stored, extra: "ignored" }));

    const saved = readCreateTicketDraft(createTicketScope());
    expect(saved).toMatchObject(CREATE_TICKET_DRAFT);
    expect(saved).not.toHaveProperty("extra");
  });

  it("returns null and deletes an expired draft", () => {
    const savedAt = new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString();
    writeCreateTicketDraft(createTicketScope(), CREATE_TICKET_DRAFT, savedAt);

    expect(readCreateTicketDraft(createTicketScope())).toBeNull();
    expect(storage.length).toBe(0);
  });

  it("keeps a draft inside the 24 hour window", () => {
    const savedAt = new Date(Date.now() - 23 * 60 * 60 * 1000).toISOString();
    writeCreateTicketDraft(createTicketScope(), CREATE_TICKET_DRAFT, savedAt);

    expect(readCreateTicketDraft(createTicketScope())?.idempotencyKey).toBe(
      CREATE_TICKET_DRAFT.idempotencyKey,
    );
  });

  it("returns null for malformed JSON or an invalid shape", () => {
    writeCreateTicketDraft(createTicketScope(), CREATE_TICKET_DRAFT);
    const key = storage.key(0) ?? "";

    storage.setItem(key, "not-json");
    expect(readCreateTicketDraft(createTicketScope())).toBeNull();

    const now = new Date().toISOString();
    for (const candidate of [
      { ...CREATE_TICKET_DRAFT, subject: 1, savedAt: now },
      { ...CREATE_TICKET_DRAFT, description: null, savedAt: now },
      { ...CREATE_TICKET_DRAFT, subject: " ", description: " ", savedAt: now },
      { ...CREATE_TICKET_DRAFT, idempotencyKey: "", savedAt: now },
      { ...CREATE_TICKET_DRAFT, savedAt: "not-a-date" },
      { subject: "Only subject", savedAt: now },
    ]) {
      storage.setItem(key, JSON.stringify(candidate));
      expect(readCreateTicketDraft(createTicketScope())).toBeNull();
    }
  });

  it("removes the entry when both fields are empty or the key is missing", () => {
    writeCreateTicketDraft(createTicketScope(), CREATE_TICKET_DRAFT);
    writeCreateTicketDraft(createTicketScope(), {
      subject: "   ",
      description: " \n ",
      idempotencyKey: CREATE_TICKET_DRAFT.idempotencyKey,
    });
    expect(storage.length).toBe(0);

    writeCreateTicketDraft(createTicketScope(), CREATE_TICKET_DRAFT);
    writeCreateTicketDraft(createTicketScope(), {
      ...CREATE_TICKET_DRAFT,
      idempotencyKey: "",
    });
    expect(storage.length).toBe(0);
  });

  it("never throws when storage access throws", () => {
    const throwing = {
      get length(): number {
        throw new Error("storage disabled");
      },
      getItem() {
        throw new Error("storage disabled");
      },
      setItem() {
        throw new Error("storage disabled");
      },
      removeItem() {
        throw new Error("storage disabled");
      },
      key() {
        throw new Error("storage disabled");
      },
      clear() {
        throw new Error("storage disabled");
      },
    } as unknown as Storage;
    vi.stubGlobal("window", { sessionStorage: throwing });

    expect(readCreateTicketDraft(createTicketScope())).toBeNull();
    expect(() =>
      writeCreateTicketDraft(createTicketScope(), CREATE_TICKET_DRAFT),
    ).not.toThrow();
    expect(() => clearCreateTicketDraft(createTicketScope())).not.toThrow();
  });

  it("is a no-op during server rendering", () => {
    vi.stubGlobal("window", undefined);

    expect(readCreateTicketDraft(createTicketScope())).toBeNull();
    expect(() =>
      writeCreateTicketDraft(createTicketScope(), CREATE_TICKET_DRAFT),
    ).not.toThrow();
    expect(() => clearCreateTicketDraft(createTicketScope())).not.toThrow();
  });

  it("clears one scope without touching another scope or reply drafts", () => {
    writeCreateTicketDraft(createTicketScope(), CREATE_TICKET_DRAFT);
    writeCreateTicketDraft(createTicketScope({ orgSlug: "other-org" }), {
      ...CREATE_TICKET_DRAFT,
      idempotencyKey: "22222222-2222-4222-8222-222222222222",
    });
    writeDraft(scope(), "Reply draft");

    clearCreateTicketDraft(createTicketScope());

    expect(readCreateTicketDraft(createTicketScope())).toBeNull();
    expect(
      readCreateTicketDraft(createTicketScope({ orgSlug: "other-org" }))
        ?.idempotencyKey,
    ).toBe("22222222-2222-4222-8222-222222222222");
    expect(readDraft(scope())?.body).toBe("Reply draft");
  });

  it("clears create ticket drafts with all drafts but leaves unrelated keys", () => {
    writeCreateTicketDraft(createTicketScope(), CREATE_TICKET_DRAFT);
    storage.setItem("tcktr:other", "keep");
    storage.setItem("unrelated", "keep");

    clearAllDrafts();

    expect(readCreateTicketDraft(createTicketScope())).toBeNull();
    expect(storage.getItem("tcktr:other")).toBe("keep");
    expect(storage.getItem("unrelated")).toBe("keep");
  });
});

const CREATE_ORGANIZATION_SCOPE: CreateOrganizationDraftScope = {
  viewerId: "90000000-0000-4000-8000-000000000001",
};

const CREATE_ORGANIZATION_DRAFT = {
  name: "Acme Support",
  slug: "acme-support",
};

function createOrganizationScope(
  overrides: Partial<CreateOrganizationDraftScope> = {},
): CreateOrganizationDraftScope {
  return { ...CREATE_ORGANIZATION_SCOPE, ...overrides };
}

describe("create organisation draft", () => {
  it("round-trips the draft and separates the viewer", () => {
    writeCreateOrganizationDraft(
      createOrganizationScope(),
      CREATE_ORGANIZATION_DRAFT,
    );

    expect(
      readCreateOrganizationDraft(createOrganizationScope()),
    ).toMatchObject(CREATE_ORGANIZATION_DRAFT);
    expect(
      readCreateOrganizationDraft(
        createOrganizationScope({ viewerId: "another-viewer" }),
      ),
    ).toBeNull();
  });

  it("writes only the viewer into the key and allowlisted fields into the value", () => {
    const draftWithExtra = {
      ...CREATE_ORGANIZATION_DRAFT,
      extra: "must-not-store",
    };
    writeCreateOrganizationDraft(createOrganizationScope(), draftWithExtra);

    const key = storage.key(0) ?? "";
    expect(key).toBe(
      [
        CREATE_ORGANIZATION_STORAGE_PREFIX,
        encodeURIComponent(CREATE_ORGANIZATION_SCOPE.viewerId),
      ].join(":"),
    );
    const stored = JSON.parse(storage.getItem(key) ?? "{}");
    expect(Object.keys(stored).sort()).toEqual(["name", "savedAt", "slug"]);
  });

  it("returns null and deletes an expired draft", () => {
    const savedAt = new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString();
    writeCreateOrganizationDraft(
      createOrganizationScope(),
      CREATE_ORGANIZATION_DRAFT,
      savedAt,
    );

    expect(readCreateOrganizationDraft(createOrganizationScope())).toBeNull();
    expect(storage.length).toBe(0);
  });

  it("keeps a draft inside the 24 hour window", () => {
    const savedAt = new Date(Date.now() - 23 * 60 * 60 * 1000).toISOString();
    writeCreateOrganizationDraft(
      createOrganizationScope(),
      CREATE_ORGANIZATION_DRAFT,
      savedAt,
    );

    expect(readCreateOrganizationDraft(createOrganizationScope())?.slug).toBe(
      CREATE_ORGANIZATION_DRAFT.slug,
    );
  });

  it("returns null for malformed JSON or an invalid shape", () => {
    writeCreateOrganizationDraft(
      createOrganizationScope(),
      CREATE_ORGANIZATION_DRAFT,
    );
    const key = storage.key(0) ?? "";
    const now = new Date().toISOString();

    storage.setItem(key, "not-json");
    expect(readCreateOrganizationDraft(createOrganizationScope())).toBeNull();

    for (const candidate of [
      { ...CREATE_ORGANIZATION_DRAFT, name: 1, savedAt: now },
      { ...CREATE_ORGANIZATION_DRAFT, slug: null, savedAt: now },
      { name: " ", slug: " ", savedAt: now },
      { ...CREATE_ORGANIZATION_DRAFT, savedAt: "not-a-date" },
      { name: "Only name", savedAt: now },
    ]) {
      storage.setItem(key, JSON.stringify(candidate));
      expect(readCreateOrganizationDraft(createOrganizationScope())).toBeNull();
    }
  });

  it("removes the entry when both fields are empty", () => {
    writeCreateOrganizationDraft(
      createOrganizationScope(),
      CREATE_ORGANIZATION_DRAFT,
    );
    writeCreateOrganizationDraft(createOrganizationScope(), {
      name: "   ",
      slug: " \n ",
    });

    expect(storage.length).toBe(0);
  });

  it("never throws when storage access throws", () => {
    const throwing = {
      get length(): number {
        throw new Error("storage disabled");
      },
      getItem() {
        throw new Error("storage disabled");
      },
      setItem() {
        throw new Error("storage disabled");
      },
      removeItem() {
        throw new Error("storage disabled");
      },
      key() {
        throw new Error("storage disabled");
      },
      clear() {
        throw new Error("storage disabled");
      },
    } as unknown as Storage;
    vi.stubGlobal("window", { sessionStorage: throwing });

    expect(readCreateOrganizationDraft(createOrganizationScope())).toBeNull();
    expect(() =>
      writeCreateOrganizationDraft(
        createOrganizationScope(),
        CREATE_ORGANIZATION_DRAFT,
      ),
    ).not.toThrow();
    expect(() =>
      clearCreateOrganizationDraft(createOrganizationScope()),
    ).not.toThrow();
  });

  it("is a no-op during server rendering", () => {
    vi.stubGlobal("window", undefined);

    expect(readCreateOrganizationDraft(createOrganizationScope())).toBeNull();
    expect(() =>
      writeCreateOrganizationDraft(
        createOrganizationScope(),
        CREATE_ORGANIZATION_DRAFT,
      ),
    ).not.toThrow();
    expect(() =>
      clearCreateOrganizationDraft(createOrganizationScope()),
    ).not.toThrow();
  });

  it("clears one scope without touching another scope or other drafts", () => {
    writeCreateOrganizationDraft(
      createOrganizationScope(),
      CREATE_ORGANIZATION_DRAFT,
    );
    writeCreateOrganizationDraft(
      createOrganizationScope({ viewerId: "another-viewer" }),
      { ...CREATE_ORGANIZATION_DRAFT, slug: "other-org" },
    );
    writeDraft(scope(), "Reply draft");

    clearCreateOrganizationDraft(createOrganizationScope());

    expect(readCreateOrganizationDraft(createOrganizationScope())).toBeNull();
    expect(
      readCreateOrganizationDraft(
        createOrganizationScope({ viewerId: "another-viewer" }),
      )?.slug,
    ).toBe("other-org");
    expect(readDraft(scope())?.body).toBe("Reply draft");
  });

  it("clears create organisation drafts with all drafts but leaves unrelated keys", () => {
    writeCreateOrganizationDraft(
      createOrganizationScope(),
      CREATE_ORGANIZATION_DRAFT,
    );
    storage.setItem("tcktr:other", "keep");
    storage.setItem("unrelated", "keep");

    clearAllDrafts();

    expect(readCreateOrganizationDraft(createOrganizationScope())).toBeNull();
    expect(storage.getItem("tcktr:other")).toBe("keep");
    expect(storage.getItem("unrelated")).toBe("keep");
  });
});

const SETTINGS_SCOPE: OrganizationSettingsDraftScope = {
  viewerId: "90000000-0000-4000-8000-000000000001",
  organizationId: "20000000-0000-4000-8000-000000000001",
};

const SETTINGS_DRAFT = {
  name: "Acme Support Renamed",
  slug: "acme-support-renamed",
};

function settingsScope(
  overrides: Partial<OrganizationSettingsDraftScope> = {},
): OrganizationSettingsDraftScope {
  return { ...SETTINGS_SCOPE, ...overrides };
}

describe("organisation settings draft", () => {
  it("round-trips the draft and separates viewer and organisation", () => {
    writeOrganizationSettingsDraft(settingsScope(), SETTINGS_DRAFT);

    expect(readOrganizationSettingsDraft(settingsScope())).toMatchObject(
      SETTINGS_DRAFT,
    );
    expect(
      readOrganizationSettingsDraft(settingsScope({ viewerId: "another" })),
    ).toBeNull();
    expect(
      readOrganizationSettingsDraft(
        settingsScope({
          organizationId: "20000000-0000-4000-8000-000000000002",
        }),
      ),
    ).toBeNull();
  });

  it("writes only viewer and organisation into the key and allowlisted fields into the value", () => {
    const draftWithExtra = {
      ...SETTINGS_DRAFT,
      extra: "must-not-store",
    };
    writeOrganizationSettingsDraft(settingsScope(), draftWithExtra);

    const key = storage.key(0) ?? "";
    expect(key).toBe(
      [
        ORGANIZATION_SETTINGS_STORAGE_PREFIX,
        encodeURIComponent(SETTINGS_SCOPE.viewerId),
        encodeURIComponent(SETTINGS_SCOPE.organizationId),
      ].join(":"),
    );
    const stored = JSON.parse(storage.getItem(key) ?? "{}");
    expect(Object.keys(stored).sort()).toEqual(["name", "savedAt", "slug"]);
  });

  it("returns null and deletes an expired draft", () => {
    const savedAt = new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString();
    writeOrganizationSettingsDraft(settingsScope(), SETTINGS_DRAFT, savedAt);

    expect(readOrganizationSettingsDraft(settingsScope())).toBeNull();
    expect(storage.length).toBe(0);
  });

  it("keeps a draft inside the 24 hour window", () => {
    const savedAt = new Date(Date.now() - 23 * 60 * 60 * 1000).toISOString();
    writeOrganizationSettingsDraft(settingsScope(), SETTINGS_DRAFT, savedAt);

    expect(readOrganizationSettingsDraft(settingsScope())?.name).toBe(
      SETTINGS_DRAFT.name,
    );
  });

  it("returns null for malformed JSON or an invalid shape", () => {
    writeOrganizationSettingsDraft(settingsScope(), SETTINGS_DRAFT);
    const key = storage.key(0) ?? "";
    const now = new Date().toISOString();

    storage.setItem(key, "not-json");
    expect(readOrganizationSettingsDraft(settingsScope())).toBeNull();

    for (const candidate of [
      { ...SETTINGS_DRAFT, name: 1, savedAt: now },
      { ...SETTINGS_DRAFT, slug: null, savedAt: now },
      { name: " ", slug: " ", savedAt: now },
      { ...SETTINGS_DRAFT, savedAt: "not-a-date" },
      { slug: "only-slug", savedAt: now },
    ]) {
      storage.setItem(key, JSON.stringify(candidate));
      expect(readOrganizationSettingsDraft(settingsScope())).toBeNull();
    }
  });

  it("removes the entry when both fields are empty", () => {
    writeOrganizationSettingsDraft(settingsScope(), SETTINGS_DRAFT);
    writeOrganizationSettingsDraft(settingsScope(), {
      name: "   ",
      slug: " \n ",
    });

    expect(storage.length).toBe(0);
  });

  it("never throws when storage access throws", () => {
    const throwing = {
      get length(): number {
        throw new Error("storage disabled");
      },
      getItem() {
        throw new Error("storage disabled");
      },
      setItem() {
        throw new Error("storage disabled");
      },
      removeItem() {
        throw new Error("storage disabled");
      },
      key() {
        throw new Error("storage disabled");
      },
      clear() {
        throw new Error("storage disabled");
      },
    } as unknown as Storage;
    vi.stubGlobal("window", { sessionStorage: throwing });

    expect(readOrganizationSettingsDraft(settingsScope())).toBeNull();
    expect(() =>
      writeOrganizationSettingsDraft(settingsScope(), SETTINGS_DRAFT),
    ).not.toThrow();
    expect(() => clearOrganizationSettingsDraft(settingsScope())).not.toThrow();
  });

  it("is a no-op during server rendering", () => {
    vi.stubGlobal("window", undefined);

    expect(readOrganizationSettingsDraft(settingsScope())).toBeNull();
    expect(() =>
      writeOrganizationSettingsDraft(settingsScope(), SETTINGS_DRAFT),
    ).not.toThrow();
    expect(() => clearOrganizationSettingsDraft(settingsScope())).not.toThrow();
  });

  it("clears one scope without touching another scope or other drafts", () => {
    writeOrganizationSettingsDraft(settingsScope(), SETTINGS_DRAFT);
    writeOrganizationSettingsDraft(
      settingsScope({
        organizationId: "20000000-0000-4000-8000-000000000002",
      }),
      { ...SETTINGS_DRAFT, name: "Other organisation" },
    );
    writeDraft(scope(), "Reply draft");

    clearOrganizationSettingsDraft(settingsScope());

    expect(readOrganizationSettingsDraft(settingsScope())).toBeNull();
    expect(
      readOrganizationSettingsDraft(
        settingsScope({
          organizationId: "20000000-0000-4000-8000-000000000002",
        }),
      )?.name,
    ).toBe("Other organisation");
    expect(readDraft(scope())?.body).toBe("Reply draft");
  });

  it("clears organisation settings drafts with all drafts but leaves unrelated keys", () => {
    writeOrganizationSettingsDraft(settingsScope(), SETTINGS_DRAFT);
    storage.setItem("tcktr:other", "keep");
    storage.setItem("unrelated", "keep");

    clearAllDrafts();

    expect(readOrganizationSettingsDraft(settingsScope())).toBeNull();
    expect(storage.getItem("tcktr:other")).toBe("keep");
    expect(storage.getItem("unrelated")).toBe("keep");
  });
});
