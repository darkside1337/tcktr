import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getVerifiedClaims: vi.fn(),
  getVisibleAvatarPathForClaims: vi.fn(),
  createAvatarSignedUrl: vi.fn(),
}));

vi.mock("../../../lib/auth/server", () => ({
  getVerifiedClaims: mocks.getVerifiedClaims,
}));
vi.mock("../queries", () => ({
  getVisibleAvatarPathForClaims: mocks.getVisibleAvatarPathForClaims,
}));
vi.mock("../../../lib/storage", () => ({
  createAvatarSignedUrl: mocks.createAvatarSignedUrl,
}));

import { GET, dynamic } from "../../../app/api/avatars/[userId]/route";

const USER_ID = "98000000-0000-4000-8000-000000000001";
const claims = { sub: "u1", claims: { sub: "u1", role: "authenticated" } };
const avatarPath = `${USER_ID}/8e7d7c6b-0000-4000-8000-000000000001`;
const signedUrl =
  "http://127.0.0.1:54321/storage/v1/object/sign/avatars/path?token=t";

function callRoute(userId: string) {
  return GET(new Request(`http://localhost/api/avatars/${userId}`), {
    params: Promise.resolve({ userId }),
  });
}

async function expectBlank404(response: Response) {
  expect(response.status).toBe(404);
  expect(response.headers.get("cache-control")).toContain("no-store");
  expect(response.headers.get("location")).toBeNull();
  expect(response.headers.get("content-type")).toBeNull();
  expect(await response.text()).toBe("");
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("avatar download Route Handler", () => {
  it("validates the UUID and claims before any lookup or sign", async () => {
    for (const userId of [
      "not-a-uuid",
      "",
      "98000000000040008000000000000001",
    ]) {
      const response = await callRoute(userId);
      await expectBlank404(response);
    }
    expect(mocks.getVerifiedClaims).not.toHaveBeenCalled();
    expect(mocks.getVisibleAvatarPathForClaims).not.toHaveBeenCalled();
    expect(mocks.createAvatarSignedUrl).not.toHaveBeenCalled();

    mocks.getVerifiedClaims.mockResolvedValue(null);
    const unauth = await callRoute(USER_ID);
    await expectBlank404(unauth);
    expect(mocks.getVerifiedClaims).toHaveBeenCalledTimes(1);
    expect(mocks.getVisibleAvatarPathForClaims).not.toHaveBeenCalled();
    expect(mocks.createAvatarSignedUrl).not.toHaveBeenCalled();
  });

  it("returns a blank 404 when the profile is invisible or has no avatar", async () => {
    mocks.getVerifiedClaims.mockResolvedValue(claims);
    mocks.getVisibleAvatarPathForClaims.mockResolvedValue(null);

    const response = await callRoute(USER_ID);

    await expectBlank404(response);
    expect(mocks.getVisibleAvatarPathForClaims).toHaveBeenCalledWith(
      claims,
      USER_ID,
    );
    expect(mocks.createAvatarSignedUrl).not.toHaveBeenCalled();
  });

  it("redirects to the 60-second signed URL with private, no-store and never bytes", async () => {
    mocks.getVerifiedClaims.mockResolvedValue(claims);
    mocks.getVisibleAvatarPathForClaims.mockResolvedValue(avatarPath);
    mocks.createAvatarSignedUrl.mockResolvedValue(signedUrl);

    const response = await callRoute(USER_ID);

    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe(signedUrl);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.body).toBeNull();
    expect(await response.text()).toBe("");
    expect(mocks.getVisibleAvatarPathForClaims).toHaveBeenCalledWith(
      claims,
      USER_ID,
    );
    expect(mocks.createAvatarSignedUrl).toHaveBeenCalledWith(avatarPath);
  });

  it("returns a blank 404 when signing or lookup fails", async () => {
    mocks.getVerifiedClaims.mockResolvedValue(claims);
    mocks.getVisibleAvatarPathForClaims.mockRejectedValueOnce(
      new Error("lookup failed"),
    );
    await expectBlank404(await callRoute(USER_ID));

    mocks.getVisibleAvatarPathForClaims.mockResolvedValueOnce(avatarPath);
    mocks.createAvatarSignedUrl.mockRejectedValueOnce(new Error("store down"));
    await expectBlank404(await callRoute(USER_ID));
  });

  it("exports a force-dynamic route", () => {
    expect(dynamic).toBe("force-dynamic");
  });
});
