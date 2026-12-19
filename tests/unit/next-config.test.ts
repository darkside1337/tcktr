import { describe, expect, it } from "vitest";

import { nextConfig } from "../../next.config";

describe("next.config headers", () => {
  it("allows the 3 MB avatar server-action body limit", () => {
    expect(nextConfig.experimental?.serverActions?.bodySizeLimit).toBe("3mb");
  });

  it("applies security headers to all routes", async () => {
    const headers = await nextConfig.headers!();

    expect(headers).toEqual([
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          {
            key: "Strict-Transport-Security",
            value: "max-age=31536000; includeSubDomains",
          },
        ],
      },
    ]);
  });
});
