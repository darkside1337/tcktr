import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import {
  type LogoArrangement,
  VIEW_BOXES,
} from "../../components/shared/tcktr-logo";

function read(relativePath: string): Buffer {
  return readFileSync(fileURLToPath(new URL(relativePath, import.meta.url)));
}

function svgViewBox(source: string): string | undefined {
  return source.match(/viewBox="([^"]+)"/)?.[1];
}

// Each downloadable SVG is the same artwork as one React arrangement, so the
// two viewBoxes must agree or the download is cropped differently than the app.
const BRAND_FILES: Record<string, LogoArrangement> = {
  "tcktr-primary-horizontal.svg": "horizontal",
  "tcktr-reverse.svg": "horizontal",
  "tcktr-monochrome.svg": "horizontal",
  "tcktr-stacked.svg": "stacked",
  "tcktr-symbol.svg": "symbol",
  "tcktr-wordmark.svg": "wordmark",
  "tcktr-monogram.svg": "monogram",
};

describe("brand SVG viewBoxes", () => {
  it.each(Object.entries(BRAND_FILES))(
    "%s matches the %s React lockup",
    (file, arrangement) => {
      const source = read(`../../public/brand/tcktr/${file}`).toString("utf8");

      expect(svgViewBox(source)).toBe(VIEW_BOXES[arrangement]);
    },
  );

  it("the wordmark and monochrome downloads are no larger than their lockups", () => {
    // Both files used to carry dead space (380x140 and 650x220).
    expect(VIEW_BOXES.wordmark).toBe("0 0 240 140");
    expect(VIEW_BOXES.horizontal).toBe("26 2 458 164");
  });
});

describe("app icon assets", () => {
  it("app/icon.svg is a well-formed Tcktr mark", () => {
    const source = read("../../app/icon.svg").toString("utf8");

    expect(svgViewBox(source)).toBe("0 0 64 64");
    expect(source).toContain("<title");
    expect(source).toContain('fill="#0B1B35"');
    expect(source).toContain('fill="#08BFA5"');
    expect(source.match(/<path /g)?.length).toBe(2);
  });

  it("app/favicon.ico is a valid ICO with 16, 32 and 48 px frames", () => {
    const ico = read("../../app/favicon.ico");

    // ICONDIR: reserved 0, type 1 (icon), then the frame count.
    expect(ico.readUInt16LE(0)).toBe(0);
    expect(ico.readUInt16LE(2)).toBe(1);
    const count = ico.readUInt16LE(4);
    expect(count).toBe(3);

    const sizes: number[] = [];
    for (let i = 0; i < count; i += 1) {
      const entry = 6 + i * 16;
      // A zero width/height byte means 256 px.
      const width = ico[entry] || 256;
      const height = ico[entry + 1] || 256;
      const offset = ico.readUInt32LE(entry + 12);
      const length = ico.readUInt32LE(entry + 8);

      expect(width).toBe(height);
      expect(length).toBeGreaterThan(0);
      expect(offset + length).toBeLessThanOrEqual(ico.length);
      // Pillow embeds PNG frames; verify each frame starts with the signature.
      expect(ico.subarray(offset, offset + 4)).toEqual(
        Buffer.from([0x89, 0x50, 0x4e, 0x47]),
      );
      sizes.push(width);
    }

    expect(sizes.sort((a, b) => a - b)).toEqual([16, 32, 48]);
  });

  it("app/apple-icon.png is a 180 px PNG", () => {
    const png = read("../../app/apple-icon.png");

    expect(png.subarray(0, 8)).toEqual(
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    );
    // IHDR is the first chunk: length, type, then width and height.
    expect(png.subarray(12, 16).toString("ascii")).toBe("IHDR");
    expect(png.readUInt32BE(16)).toBe(180);
    expect(png.readUInt32BE(20)).toBe(180);
  });
});
