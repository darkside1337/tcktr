import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearAllDrafts,
  clearDraft,
  readDraft,
  writeDraft,
  type DraftScope,
} from "../session-drafts";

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
