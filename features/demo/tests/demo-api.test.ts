import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  isDemoEnabled: vi.fn(),
  getDemoVerifiedClaims: vi.fn(),
  requireUser: vi.fn(),
  listNotifications: vi.fn(),
  getUnreadCounts: vi.fn(),
  listNotificationsForClaims: vi.fn(),
  getUnreadCountsForClaims: vi.fn(),
  getAttachmentDownload: vi.fn(),
  getVisibleAvatarPathForClaims: vi.fn(),
}));

vi.mock("@/lib/demo/config", () => ({
  isDemoEnabled: mocks.isDemoEnabled,
}));
vi.mock("@/lib/auth/server", () => ({
  getDemoVerifiedClaims: mocks.getDemoVerifiedClaims,
  requireUser: mocks.requireUser,
}));
vi.mock("@/features/notifications/queries", () => ({
  listNotificationsForClaims: mocks.listNotificationsForClaims,
  getUnreadCountsForClaims: mocks.getUnreadCountsForClaims,
  listNotifications: mocks.listNotifications,
  getUnreadCounts: mocks.getUnreadCounts,
}));
vi.mock("@/features/attachments/queries", () => ({
  getAttachmentDownload: mocks.getAttachmentDownload,
}));
vi.mock("@/features/account/queries", () => ({
  getVisibleAvatarPathForClaims: mocks.getVisibleAvatarPathForClaims,
}));

import { GET as realNotifications } from "@/app/api/notifications/route";
import { GET as demoNotifications } from "@/app/demo/api/notifications/route";
import { GET as demoDownload } from "@/app/demo/api/attachments/[attachmentId]/download/route";
import { GET as demoAvatar } from "@/app/demo/api/avatars/[userId]/route";
import { UnauthenticatedError } from "@/lib/observability/errors";

const CLAIMS = { sub: "demo-user", claims: { sub: "demo-user" } };
const ID = "8c0f9a84-4b7c-4bb2-9eb3-2c4f1e4f7a10";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.isDemoEnabled.mockReturnValue(true);
  mocks.getDemoVerifiedClaims.mockResolvedValue(CLAIMS);
  mocks.requireUser.mockResolvedValue({ id: "real-user" });
  mocks.listNotifications.mockResolvedValue([]);
  mocks.getUnreadCounts.mockResolvedValue({ total: 0, organization: 0 });
  mocks.listNotificationsForClaims.mockResolvedValue([]);
  mocks.getUnreadCountsForClaims.mockResolvedValue({
    total: 0,
    organization: 0,
  });
  mocks.getAttachmentDownload.mockResolvedValue(null);
  mocks.getVisibleAvatarPathForClaims.mockResolvedValue(null);
});

describe("demo API namespace", () => {
  it("returns 404 when demo is disabled before reading any session", async () => {
    mocks.isDemoEnabled.mockReturnValue(false);
    const notifications = await demoNotifications(
      new Request("http://localhost/demo/api/notifications"),
    );
    expect(notifications.status).toBe(404);
    expect(mocks.getDemoVerifiedClaims).not.toHaveBeenCalled();

    const download = await demoDownload(
      new Request(`http://localhost/demo/api/attachments/${ID}/download`),
      { params: Promise.resolve({ attachmentId: ID }) },
    );
    expect(download.status).toBe(404);
    const avatar = await demoAvatar(
      new Request(`http://localhost/demo/api/avatars/${ID}`),
      { params: Promise.resolve({ userId: ID }) },
    );
    expect(avatar.status).toBe(404);
    expect(mocks.getAttachmentDownload).not.toHaveBeenCalled();
    expect(mocks.getVisibleAvatarPathForClaims).not.toHaveBeenCalled();
  });

  it("requires an active demo session and never consumes the real cookie", async () => {
    mocks.getDemoVerifiedClaims.mockResolvedValue(null);
    const response = await demoNotifications(
      new Request("http://localhost/demo/api/notifications"),
    );
    expect(response.status).toBe(401);
    expect(mocks.listNotificationsForClaims).not.toHaveBeenCalled();
  });

  it("serves notification reads with demo claims and demo-mode hrefs", async () => {
    const response = await demoNotifications(
      new Request(
        "http://localhost/demo/api/notifications?resource=list&limit=20",
      ),
    );
    expect(response.status).toBe(200);
    expect(mocks.listNotificationsForClaims).toHaveBeenCalledWith(
      CLAIMS,
      expect.objectContaining({ limit: 20 }),
      "demo",
    );

    mocks.listNotificationsForClaims.mockClear();
    const counts = await demoNotifications(
      new Request(
        `http://localhost/demo/api/notifications?resource=counts&organizationId=${ID}`,
      ),
    );
    expect(counts.status).toBe(200);
    expect(mocks.getUnreadCountsForClaims).toHaveBeenCalledWith(CLAIMS, ID);
  });

  it("serves demo downloads/avatars only with demo claims", async () => {
    await demoDownload(
      new Request(`http://localhost/demo/api/attachments/${ID}/download`),
      { params: Promise.resolve({ attachmentId: ID }) },
    );
    expect(mocks.getAttachmentDownload).toHaveBeenCalledWith(CLAIMS, ID);

    await demoAvatar(new Request(`http://localhost/demo/api/avatars/${ID}`), {
      params: Promise.resolve({ userId: ID }),
    });
    expect(mocks.getVisibleAvatarPathForClaims).toHaveBeenCalledWith(
      CLAIMS,
      ID,
    );
  });

  it("rejects a demo-only session on the real notifications API", async () => {
    mocks.requireUser.mockRejectedValue(new UnauthenticatedError());
    const response = await realNotifications(
      new Request("http://localhost/api/notifications"),
    );
    expect(response.status).toBe(401);
    expect(mocks.listNotifications).not.toHaveBeenCalled();
    expect(mocks.getUnreadCounts).not.toHaveBeenCalled();
  });
});
