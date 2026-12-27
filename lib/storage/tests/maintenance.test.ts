import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
}));

vi.mock("@supabase/supabase-js", () => ({
  createClient: mocks.createClient,
}));

import {
  createStorageAdmin,
  deleteStoredObjects,
  removeAvatarObjects,
} from "@/lib/storage/index";

type ListResult = {
  data: Array<{ id: string | null; name: string }>;
  error: null;
};

function mockClient() {
  const list = vi.fn(async (): Promise<ListResult> => ({
    data: [],
    error: null,
  }));
  const remove = vi.fn(async () => ({ data: [], error: null }));
  const from = vi.fn(() => ({ list, remove }));
  mocks.createClient.mockReturnValue({
    storage: { from },
  });
  return { list, remove, from };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:54321");
  vi.stubEnv("SUPABASE_SECRET_KEY", "test-secret-key");
  mockClient();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("createStorageAdmin", () => {
  it("reuses one Supabase client for listing and every delete in the run", async () => {
    const { remove } = mockClient();
    const admin = createStorageAdmin();

    await admin.listPage();
    await admin.deleteObject("a");
    await admin.deleteObject("b");

    expect(mocks.createClient).toHaveBeenCalledTimes(1);
    expect(remove).toHaveBeenCalledTimes(2);
  });

  it("pages the listing and reports the next offset until a short page", async () => {
    const { list } = mockClient();
    list
      .mockResolvedValueOnce({
        data: [
          { id: "1", name: "a" },
          { id: "2", name: "b" },
        ],
        error: null,
      })
      .mockResolvedValueOnce({
        data: [{ id: "3", name: "c" }],
        error: null,
      });

    const admin = createStorageAdmin();
    await expect(admin.listPage({ offset: 0, limit: 2 })).resolves.toEqual({
      paths: ["a", "b"],
      nextOffset: 2,
    });
    await expect(admin.listPage({ offset: 2, limit: 2 })).resolves.toEqual({
      paths: ["c"],
      nextOffset: null,
    });
    expect(list).toHaveBeenNthCalledWith(1, "", { limit: 2, offset: 0 });
    expect(list).toHaveBeenNthCalledWith(2, "", { limit: 2, offset: 2 });
  });

  it("removes a batch of paths in one call per bucket and skips empty batches", async () => {
    const { remove, from } = mockClient();

    await deleteStoredObjects([]);
    await removeAvatarObjects([]);
    expect(mocks.createClient).not.toHaveBeenCalled();

    await deleteStoredObjects(["a", "b", "c"]);
    expect(from).toHaveBeenLastCalledWith("attachments");
    expect(remove).toHaveBeenLastCalledWith(["a", "b", "c"]);

    await removeAvatarObjects(["u/1", "u/2"]);
    expect(from).toHaveBeenLastCalledWith("avatars");
    expect(remove).toHaveBeenLastCalledWith(["u/1", "u/2"]);
    expect(remove).toHaveBeenCalledTimes(2);
  });

  it("skips entries without an id or name", async () => {
    const { list } = mockClient();
    list.mockResolvedValueOnce({
      data: [
        { id: null, name: "folder" },
        { id: "1", name: "" },
        { id: "2", name: "object" },
      ],
      error: null,
    });

    await expect(createStorageAdmin().listPage()).resolves.toEqual({
      paths: ["object"],
      nextOffset: null,
    });
  });
});
