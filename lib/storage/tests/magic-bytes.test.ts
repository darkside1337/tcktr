import { describe, expect, it } from "vitest";
import { matchesMagicBytes } from "@/lib/storage/magic-bytes";

function bytes(...values: number[]): Uint8Array {
  return new Uint8Array(values);
}

function textBytes(value: string): Uint8Array {
  return new TextEncoder().encode(value);
}

const PNG = bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00);
const JPEG = bytes(0xff, 0xd8, 0xff, 0xe0, 0x00);
const GIF87 = textBytes("GIF87a\x01");
const GIF89 = textBytes("GIF89a\x01");
const WEBP = new Uint8Array(16);
WEBP.set(textBytes("RIFF"), 0);
WEBP.set(textBytes("WEBP"), 8);
const PDF = textBytes("%PDF-1.7");

describe("matchesMagicBytes", () => {
  it("matches exact binary signatures", () => {
    expect(matchesMagicBytes("image/png", PNG)).toBe(true);
    expect(matchesMagicBytes("image/jpeg", JPEG)).toBe(true);
    expect(matchesMagicBytes("image/gif", GIF87)).toBe(true);
    expect(matchesMagicBytes("image/gif", GIF89)).toBe(true);
    expect(matchesMagicBytes("image/webp", WEBP)).toBe(true);
    expect(matchesMagicBytes("application/pdf", PDF)).toBe(true);
  });

  it("rejects mismatched declarations", () => {
    expect(matchesMagicBytes("image/jpeg", PNG)).toBe(false);
    expect(matchesMagicBytes("image/png", JPEG)).toBe(false);
    expect(matchesMagicBytes("application/pdf", GIF89)).toBe(false);
    expect(matchesMagicBytes("image/webp", PNG)).toBe(false);
    expect(matchesMagicBytes("image/gif", WEBP)).toBe(false);
  });

  it("rejects disallowed types even with matching-looking bytes", () => {
    expect(matchesMagicBytes("application/zip", PNG)).toBe(false);
    expect(matchesMagicBytes("image/svg+xml", textBytes("<svg/>"))).toBe(false);
  });

  it("rejects empty and truncated binary signatures", () => {
    expect(matchesMagicBytes("image/png", bytes())).toBe(false);
    expect(matchesMagicBytes("image/png", PNG.slice(0, 7))).toBe(false);
    expect(matchesMagicBytes("image/jpeg", bytes(0xff, 0xd8))).toBe(false);
    expect(matchesMagicBytes("application/pdf", textBytes("%PDF"))).toBe(false);
    expect(matchesMagicBytes("image/webp", textBytes("RIFF1234WEB"))).toBe(
      false,
    );
  });

  it("accepts valid UTF-8 text for every text type", () => {
    expect(matchesMagicBytes("text/plain", textBytes("Hello, world!\n"))).toBe(
      true,
    );
    expect(matchesMagicBytes("text/csv", textBytes("a,b\r\n1,2"))).toBe(true);
    expect(matchesMagicBytes("text/markdown", textBytes("# Title\t✓\n"))).toBe(
      true,
    );
  });

  it("rejects truncated UTF-8 at EOF when the probe covers the whole object", () => {
    // "é" is 0xc3 0xa9; the object ends after the lead byte.
    expect(matchesMagicBytes("text/plain", bytes(0x61, 0xc3))).toBe(false);
    // "✓" is 3 bytes; the object ends after two bytes.
    expect(matchesMagicBytes("text/plain", bytes(0x61, 0xe2, 0x9c))).toBe(
      false,
    );
    expect(
      matchesMagicBytes("text/plain", bytes(0x61, 0xc3), {
        trailingBytesTruncated: false,
      }),
    ).toBe(false);
  });

  it("accepts a valid multibyte sequence split at a truncated probe boundary", () => {
    // Only a ranged prefix cut at the probe limit may end mid-character.
    expect(
      matchesMagicBytes("text/plain", bytes(0x61, 0xc3), {
        trailingBytesTruncated: true,
      }),
    ).toBe(true);
    expect(
      matchesMagicBytes("text/plain", bytes(0x61, 0xe2, 0x9c), {
        trailingBytesTruncated: true,
      }),
    ).toBe(true);
    expect(
      matchesMagicBytes("text/plain", textBytes("complete ✓"), {
        trailingBytesTruncated: true,
      }),
    ).toBe(true);
  });

  it("rejects empty text", () => {
    expect(matchesMagicBytes("text/plain", bytes())).toBe(false);
  });

  it("rejects NUL, disallowed C0 controls, DEL and invalid UTF-8", () => {
    expect(matchesMagicBytes("text/plain", bytes(0x61, 0x00, 0x62))).toBe(
      false,
    );
    expect(matchesMagicBytes("text/plain", bytes(0x01, 0x61))).toBe(false);
    expect(matchesMagicBytes("text/plain", bytes(0x1f))).toBe(false);
    expect(matchesMagicBytes("text/plain", bytes(0x61, 0x7f))).toBe(false);
    expect(matchesMagicBytes("text/plain", bytes(0xff, 0xfe))).toBe(false);
    expect(matchesMagicBytes("text/plain", bytes(0xc3, 0x28))).toBe(false);
    // Lone continuation byte.
    expect(matchesMagicBytes("text/plain", bytes(0x80))).toBe(false);
  });

  it("rejects binary content declared as text", () => {
    expect(matchesMagicBytes("text/plain", PNG)).toBe(false);
    expect(matchesMagicBytes("text/markdown", bytes(0x00, 0x01))).toBe(false);
  });
});
