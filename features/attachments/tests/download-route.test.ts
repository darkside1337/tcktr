import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getVerifiedClaims: vi.fn(),
  getAttachmentDownload: vi.fn(),
}));

vi.mock("../../../lib/auth/server", () => ({
  getVerifiedClaims: mocks.getVerifiedClaims,
}));
vi.mock("../queries", () => ({
  getAttachmentDownload: mocks.getAttachmentDownload,
}));

import { GET } from "../../../app/api/attachments/[attachmentId]/download/route";

const ATTACHMENT_ID = "d9000000-0000-4000-8000-000000000001";
const claims = { sub: "u1", claims: { sub: "u1", role: "authenticated" } };
const signedUrl =
  "http://127.0.0.1:54321/storage/v1/object/sign/attachments/p?token=t";

function callRoute(attachmentId: string) {
  return GET(
    new Request(`http://localhost/api/attachments/${attachmentId}/download`),
    {
      params: Promise.resolve({ attachmentId }),
    },
  );
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("attachment download Route Handler", () => {
  it("redirects to the 60-second signed URL with 302 and no-store", async () => {
    mocks.getVerifiedClaims.mockResolvedValue(claims);
    mocks.getAttachmentDownload.mockResolvedValue({
      signedUrl,
      filename: "note.txt",
      contentType: "text/plain",
    });

    const response = await callRoute(ATTACHMENT_ID);

    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe(signedUrl);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(mocks.getAttachmentDownload).toHaveBeenCalledWith(
      claims,
      ATTACHMENT_ID,
    );
  });

  it.each([
    ["malformed UUID", "not-a-uuid"],
    ["unknown id", "d9000000-0000-4000-8000-000000000099"],
  ])(
    "returns a blank 404 for %s without a Location header",
    async (_label, id) => {
      mocks.getVerifiedClaims.mockResolvedValue(claims);
      mocks.getAttachmentDownload.mockResolvedValue(null);

      const response = await callRoute(id);

      expect(response.status).toBe(404);
      expect(response.headers.get("cache-control")).toContain("no-store");
      expect(response.headers.get("location")).toBeNull();
      expect(await response.text()).toBe("");
      if (id === "not-a-uuid") {
        expect(mocks.getAttachmentDownload).not.toHaveBeenCalled();
      }
    },
  );

  it("returns 404 for null claims, a null download and mint failure", async () => {
    mocks.getVerifiedClaims.mockResolvedValue(null);
    let response = await callRoute(ATTACHMENT_ID);
    expect(response.status).toBe(404);
    expect(response.headers.get("location")).toBeNull();
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(mocks.getAttachmentDownload).not.toHaveBeenCalled();

    mocks.getVerifiedClaims.mockResolvedValue(claims);
    mocks.getAttachmentDownload.mockResolvedValue(null);
    response = await callRoute(ATTACHMENT_ID);
    expect(response.status).toBe(404);
    expect(response.headers.get("location")).toBeNull();

    mocks.getAttachmentDownload.mockRejectedValue(new Error("mint failed"));
    response = await callRoute(ATTACHMENT_ID);
    expect(response.status).toBe(404);
    expect(response.headers.get("location")).toBeNull();
    expect(response.headers.get("cache-control")).toContain("no-store");
  });

  it("returns 404 for a suspended or unauthorised member whose query yields null", async () => {
    mocks.getVerifiedClaims.mockResolvedValue(claims);
    mocks.getAttachmentDownload.mockResolvedValue(null);
    const response = await callRoute(ATTACHMENT_ID);
    expect(response.status).toBe(404);
    expect(response.headers.get("location")).toBeNull();
  });

  it("never proxies bytes: the response has no body", async () => {
    mocks.getVerifiedClaims.mockResolvedValue(claims);
    mocks.getAttachmentDownload.mockResolvedValue({
      signedUrl,
      filename: "a.txt",
      contentType: "text/plain",
    });
    const response = await callRoute(ATTACHMENT_ID);
    expect(response.status).toBe(302);
    expect(response.body).toBeNull();
  });

  it("exports a force-dynamic route", async () => {
    const route =
      await import("../../../app/api/attachments/[attachmentId]/download/route");
    expect(route.dynamic).toBe("force-dynamic");
  });
});
