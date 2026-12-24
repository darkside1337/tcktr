import { describe, expect, it } from "vitest";
import {
  NOTIFICATIONS_REALTIME_CHANNEL,
  notificationsRealtimeInstanceId,
  notificationsRealtimeTopic,
} from "@/features/notifications/realtime";

// The realtime.messages policy scopes broadcast reads to
// `notifications-<auth.uid()>-<suffix>`; this builder is the client half of
// that contract.
describe("notificationsRealtimeTopic", () => {
  const userId = "6f1c2f7e-8a1b-4c3d-9e0f-1a2b3c4d5e6f";

  it("prefixes the shared channel name with the user id", () => {
    expect(NOTIFICATIONS_REALTIME_CHANNEL).toBe("notifications");
    expect(notificationsRealtimeTopic(userId, "r1")).toBe(
      `notifications-${userId}-r1`,
    );
  });

  it("strips the punctuation React's useId can emit", () => {
    expect(notificationsRealtimeTopic(userId, ":r1:")).toBe(
      `notifications-${userId}-r1`,
    );
    expect(notificationsRealtimeTopic(userId, "«r2»")).toBe(
      `notifications-${userId}-r2`,
    );
  });
});

describe("notificationsRealtimeInstanceId", () => {
  const userId = "6f1c2f7e-8a1b-4c3d-9e0f-1a2b3c4d5e6f";

  it("returns a fresh suffix for every subscription", () => {
    const ids = Array.from({ length: 4 }, () =>
      notificationsRealtimeInstanceId(),
    );
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) {
      expect(notificationsRealtimeTopic(userId, id)).toMatch(
        new RegExp(`^notifications-${userId}-[a-zA-Z0-9_-]+$`),
      );
    }
  });
});
