import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearAllDrafts,
  clearDraft,
  clearPendingSend,
  DRAFT_STORAGE_PREFIX,
  hashBody,
  PENDING_STORAGE_PREFIX,
  readDraft,
  readPendingSend,
  writeDraft,
  writePendingSend,
  type DraftScope,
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
