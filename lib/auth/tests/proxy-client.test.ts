import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  createServerClient: vi.fn(),
}));

vi.mock("@supabase/ssr", () => ({
  createServerClient: mocks.createServerClient,
}));

import { proxy } from "@/proxy";

const env = {
  url: process.env.NEXT_PUBLIC_SUPABASE_URL,
  key: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.createServerClient.mockReturnValue({
    auth: { getClaims: vi.fn().mockResolvedValue({ data: { claims: null } }) },
  });
  process.env.NEXT_PUBLIC_SUPABASE_URL = "http://127.0.0.1:54321";
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_test";
});

afterEach(() => {
  vi.unstubAllEnvs();
  for (const [name, value] of Object.entries({
    NEXT_PUBLIC_SUPABASE_URL: env.url,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: env.key,
  })) {
    if (value === undefined) {
      delete process.env[name];
    } else {
      process.env[name] = value;
    }
  }
});

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

describe("proxy request correlation id", () => {
  it("generates a fresh id, overwrites inbound ids, and returns it on the response", async () => {
    const first = new NextRequest("http://localhost/o/acme/tickets", {
      headers: { "x-request-id": "caller-injected-id" },
    });
    const second = new NextRequest("http://localhost/o/acme/tickets", {
      headers: { "x-request-id": "caller-injected-id" },
    });

    const firstResponse = await proxy(first);
    const secondResponse = await proxy(second);

    const firstId = firstResponse.headers.get("x-request-id");
    const secondId = secondResponse.headers.get("x-request-id");
    expect(firstId).toMatch(UUID_PATTERN);
    expect(secondId).toMatch(UUID_PATTERN);
    expect(firstId).not.toBe("caller-injected-id");
    expect(firstId).not.toBe(secondId);
    expect(first.headers.get("x-request-id")).toBe(firstId);
    expect(second.headers.get("x-request-id")).toBe(secondId);
  });

  it("keeps the request id on the early non-refresh pass", async () => {
    const request = new NextRequest("http://localhost/_next/static/chunk.js", {
      headers: { "x-request-id": "caller-injected-id" },
    });

    const response = await proxy(request);

    const requestId = response.headers.get("x-request-id");
    expect(requestId).toMatch(UUID_PATTERN);
    expect(requestId).not.toBe("caller-injected-id");
    expect(request.headers.get("x-request-id")).toBe(requestId);
    expect(mocks.createServerClient).not.toHaveBeenCalled();
  });

  it("keeps the request id on the invite redirect branch", async () => {
    const request = new NextRequest(
      `http://localhost/invite/${"a".repeat(43)}`,
      { headers: { "x-request-id": "caller-injected-id" } },
    );

    const response = await proxy(request);

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("http://localhost/login");
    const requestId = response.headers.get("x-request-id");
    expect(requestId).toMatch(UUID_PATTERN);
    expect(requestId).not.toBe("caller-injected-id");
    expect(request.headers.get("x-request-id")).toBe(requestId);
  });

  it("keeps the request id when cookie refresh replaces the response", async () => {
    mocks.createServerClient.mockImplementation((_url, _key, options) => {
      options.cookies.setAll(
        [
          {
            name: "sb-refreshed",
            value: "session",
            options: { path: "/", httpOnly: true },
          },
        ],
        { "Cache-Control": "private, no-store" },
      );
      return {
        auth: {
          getClaims: vi.fn().mockResolvedValue({ data: { claims: null } }),
        },
      };
    });
    const request = new NextRequest("http://localhost/o/acme/tickets", {
      headers: { "x-request-id": "caller-injected-id" },
    });

    const response = await proxy(request);

    const requestId = response.headers.get("x-request-id");
    expect(requestId).toMatch(UUID_PATTERN);
    expect(requestId).not.toBe("caller-injected-id");
    expect(request.headers.get("x-request-id")).toBe(requestId);
    expect(response.headers.get("set-cookie")).toContain("sb-refreshed=");
    expect(response.headers.get("cache-control")).toContain("no-store");
  });
});

describe("proxy Supabase client", () => {
  it("sets non-secure session cookies outside production", async () => {
    vi.stubEnv("NODE_ENV", "test");

    await proxy(new NextRequest("http://localhost/o/acme/tickets"));

    expect(mocks.createServerClient).toHaveBeenCalledWith(
      "http://127.0.0.1:54321",
      "sb_publishable_test",
      expect.objectContaining({ cookieOptions: { secure: false } }),
    );
  });

  it("sets secure session cookies in production", async () => {
    vi.stubEnv("NODE_ENV", "production");

    await proxy(new NextRequest("http://localhost/o/acme/tickets"));

    expect(mocks.createServerClient).toHaveBeenCalledWith(
      "http://127.0.0.1:54321",
      "sb_publishable_test",
      expect.objectContaining({ cookieOptions: { secure: true } }),
    );
  });
});
