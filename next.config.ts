import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

import { demoSignInLinkFromEnv } from "./lib/demo/sign-in-link";

const demoSignInLink = demoSignInLinkFromEnv(process.env);
if (demoSignInLink.status === "invalid") {
  throw new Error(`Invalid DEMO_SIGN_IN_URL: ${demoSignInLink.reason}`);
}

export const nextConfig: NextConfig = {
  distDir: process.env.NEXT_DIST_DIR ?? ".next",
  experimental: {
    serverActions: {
      bodySizeLimit: "3mb",
    },
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          {
            key: "X-Frame-Options",
            value: "DENY",
          },
          {
            key: "Content-Security-Policy",
            value: "frame-ancestors 'none'",
          },
          {
            key: "Referrer-Policy",
            value: "no-referrer",
          },
          {
            key: "X-Content-Type-Options",
            value: "nosniff",
          },
          {
            key: "Strict-Transport-Security",
            value: "max-age=31536000; includeSubDomains",
          },
        ],
      },
    ];
  },
};

const withNextIntl = createNextIntlPlugin("./i18n/request.ts");

export default withNextIntl(nextConfig);
