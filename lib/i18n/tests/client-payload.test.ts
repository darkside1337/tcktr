import { gzipSync } from "node:zlib";

import { describe, expect, it } from "vitest";

import { pickClientMessages } from "@/lib/i18n/client-messages";
import arMessages from "@/messages/ar.json";
import enMessages from "@/messages/en.json";

// D14 starting budget (plan decision D14). The root provider receives exactly
// `pickClientMessages(await getMessages())` in app/layout.tsx, so the gzipped
// size of that filtered object is what a browser downloads for the locale.
const D14_BUDGET_BYTES = 30 * 1024;

function clientPayload(messages: Record<string, unknown>): {
  rawBytes: number;
  gzipBytes: number;
} {
  const json = JSON.stringify(pickClientMessages(messages));
  return {
    rawBytes: Buffer.byteLength(json, "utf8"),
    gzipBytes: Buffer.byteLength(gzipSync(Buffer.from(json, "utf8"))),
  };
}

describe("client catalog payload (D14)", () => {
  for (const [locale, messages] of [
    ["en", enMessages],
    ["ar", arMessages],
  ] as const) {
    it(`keeps the ${locale} client catalog within the 30 KB gzip budget`, () => {
      const { rawBytes, gzipBytes } = clientPayload(messages);

      expect(
        gzipBytes,
        `${locale} client catalog is ${gzipBytes} B gzipped (${rawBytes} B raw), ` +
          `budget ${D14_BUDGET_BYTES} B`,
      ).toBeLessThanOrEqual(D14_BUDGET_BYTES);
    });
  }
});
