import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  deleteUser: vi.fn(),
}));

vi.mock("@supabase/supabase-js", () => ({
  createClient: mocks.createClient,
}));

import { deleteAuthUser } from "@/lib/auth/admin";

const SECRET = "sb_secret_local_test_value";
const URL = "http://127.0.0.1:54321";
const USER_ID = "98000000-0000-4000-8000-000000000001";

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", URL);
  vi.stubEnv("SUPABASE_SECRET_KEY", SECRET);
  mocks.createClient.mockReturnValue({
    auth: { admin: { deleteUser: mocks.deleteUser } },
  });
  mocks.deleteUser.mockResolvedValue({ data: { user: {} }, error: null });
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("deleteAuthUser", () => {
  it("deletes the identity through the server-only admin client", async () => {
    await deleteAuthUser(USER_ID);

    expect(mocks.createClient).toHaveBeenCalledWith(
      URL,
      SECRET,
      expect.objectContaining({
        auth: expect.objectContaining({
          autoRefreshToken: false,
          persistSession: false,
        }),
      }),
    );
    expect(mocks.deleteUser).toHaveBeenCalledTimes(1);
    expect(mocks.deleteUser).toHaveBeenCalledWith(USER_ID);
  });

  it.each([
    [{ status: 404, message: "User not found" }],
    [{ statusCode: 404, message: "not found" }],
    [{ statusCode: "404", message: "missing" }],
    [{ message: "User not found" }],
    [{ message: "user_not_found" }],
    [{ message: "User does not exist" }],
  ])("treats an already-missing user as success: %j", async (error) => {
    mocks.deleteUser.mockResolvedValue({ data: null, error });
    await expect(deleteAuthUser(USER_ID)).resolves.toBeUndefined();
  });

  it("throws a sanitised error for any other admin failure", async () => {
    mocks.deleteUser.mockResolvedValue({
      data: null,
      error: { status: 500, message: "backend unavailable" },
    });

    await expect(deleteAuthUser(USER_ID)).rejects.toThrow(
      /backend unavailable/,
    );
    await expect(deleteAuthUser(USER_ID)).rejects.not.toThrow(SECRET);
  });

  it("fails closed when the server-only environment is missing", async () => {
    vi.stubEnv("SUPABASE_SECRET_KEY", "");
    await expect(deleteAuthUser(USER_ID)).rejects.toThrow(
      /SUPABASE_SECRET_KEY is not set/,
    );
    expect(mocks.createClient).not.toHaveBeenCalled();
  });
});
