import { describe, expect, it } from "vitest";
import {
  decodeMessageCursor,
  encodeMessageCursor,
} from "@/features/conversations/cursor";
import { messageCursorSchema } from "@/features/conversations/schemas";

const CURSOR = {
  createdAt: "2026-12-17T10:00:00.123456Z",
  id: "a1000000-0000-4000-8000-000000000001",
};

describe("thread message cursor", () => {
  it("accepts an exact microsecond timestamp and UUID", () => {
    expect(messageCursorSchema.safeParse(CURSOR).success).toBe(true);
  });

  it("round-trips an opaque base64url token", () => {
    const token = encodeMessageCursor(CURSOR);

    expect(token).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(token).not.toContain(CURSOR.id);
    expect(token).not.toContain("2026-");
    expect(decodeMessageCursor(token)).toEqual(CURSOR);
  });

  it("rejects malformed cursor payloads", () => {
    const invalid = [
      { createdAt: "not-a-date", id: CURSOR.id },
      { createdAt: CURSOR.createdAt, id: "not-a-uuid" },
      { createdAt: CURSOR.createdAt },
      { id: CURSOR.id },
    ];

    for (const cursor of invalid) {
      expect(messageCursorSchema.safeParse(cursor).success).toBe(false);
    }
  });

  it("rejects raw, corrupt, non-canonical and wrong-version tokens", () => {
    const wrongVersion = Buffer.from(
      JSON.stringify({ v: 2, ...CURSOR }),
      "utf8",
    ).toString("base64url");
    const padded = `${encodeMessageCursor(CURSOR)}=`;
    const rawJson = Buffer.from(JSON.stringify(CURSOR), "utf8").toString(
      "base64url",
    );
    const extraField = Buffer.from(
      JSON.stringify({ v: 1, ...CURSOR, extra: true }),
      "utf8",
    ).toString("base64url");

    const invalid = [
      "",
      "not base64url!",
      "e30",
      Buffer.from("not json", "utf8").toString("base64url"),
      wrongVersion,
      padded,
      rawJson,
      extraField,
      `${encodeMessageCursor(CURSOR)}x`,
    ];

    for (const token of invalid) {
      expect(decodeMessageCursor(token)).toBeNull();
    }
  });
});
