import { z } from "zod";
import { messageCursorSchema, type MessageCursor } from "./schemas";

// Cursors cross the client boundary, so they are opaque base64url tokens
// rather than raw keyset tuples. Only the server decodes and validates them.
const messageCursorEnvelopeSchema = z.object({
  v: z.literal(1),
  createdAt: z.iso.datetime(),
  id: z.guid(),
});

const MAX_CURSOR_LENGTH = 512;
const BASE64URL = /^[A-Za-z0-9_-]+$/;

export function encodeMessageCursor(cursor: MessageCursor): string {
  const parsed = messageCursorSchema.parse(cursor);
  const payload = JSON.stringify({
    v: 1,
    createdAt: parsed.createdAt,
    id: parsed.id,
  });
  return Buffer.from(payload, "utf8").toString("base64url");
}

export function decodeMessageCursor(token: string): MessageCursor | null {
  if (
    token.length === 0 ||
    token.length > MAX_CURSOR_LENGTH ||
    !BASE64URL.test(token)
  ) {
    return null;
  }

  let raw: string;
  try {
    raw = Buffer.from(token, "base64url").toString("utf8");
  } catch {
    return null;
  }

  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }

  const parsed = messageCursorEnvelopeSchema.safeParse(value);
  if (!parsed.success) {
    return null;
  }

  const cursor = { createdAt: parsed.data.createdAt, id: parsed.data.id };
  return encodeMessageCursor(cursor) === token ? cursor : null;
}
