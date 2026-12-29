import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
}));

vi.mock("@supabase/supabase-js", () => ({
  createClient: mocks.createClient,
}));

import { inspectStoredObject } from "@/lib/storage/index";

const signedUrl =
  "http://127.0.0.1:54321/storage/v1/object/sign/attachments/probe?token=t";

function mockSignedUrl() {
  mocks.createClient.mockReturnValue({
    storage: {
      from: () => ({
        createSignedUrl: vi.fn(async () => ({
          data: { signedUrl },
          error: null,
        })),
        remove: vi.fn(async () => ({ data: [], error: null })),
      }),
    },
  });
}

function headResponse(headers: Record<string, string>): Response {
  return {
    status: 200,
    ok: true,
    headers: new Headers(headers),
  } as Response;
}

function rangedResponse(
  bytes: Uint8Array,
  options: { status?: number; headers?: Record<string, string> } = {},
): Response {
  const status = options.status ?? 206;
  return {
    status,
    ok: status >= 200 && status < 300,
    headers: new Headers(options.headers),
    arrayBuffer: async () => bytes.slice().buffer,
  } as Response;
}

beforeEach(() => {
  vi.clearAllMocks();
  mockSignedUrl();
  vi.unstubAllGlobals();
  // The Supabase client is mocked, but storageAdminClient still validates
  // configuration, so the unit test supplies it instead of relying on .env.test.
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:54321");
  vi.stubEnv("SUPABASE_SECRET_KEY", "test-secret-key");
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("inspectStoredObject content-length validation", () => {
  it.each([
    ["missing", null],
    ["empty", ""],
    ["whitespace", "  "],
    ["non-numeric", "abc"],
    ["mixed", "12abc"],
    ["negative", "-1"],
  ])(
    "rejects a %s Content-Length as transient instead of type-mismatch",
    async (_label, value) => {
      const headers: Record<string, string> = { "content-type": "image/png" };
      if (value !== null) headers["content-length"] = value;
      const fetchMock = vi.fn(async () => headResponse(headers));
      vi.stubGlobal("fetch", fetchMock);

      await expect(
        inspectStoredObject({
          path: randomUUID(),
          reservedSizeBytes: 1024,
          contentType: "image/png",
        }),
      ).rejects.toThrow(/valid length/i);
      expect(fetchMock).toHaveBeenCalledTimes(1);
    },
  );

  it("rejects truncated UTF-8 when HEAD length is wholly inside the probe", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        headResponse({ "content-length": "2", "content-type": "text/plain" }),
      )
      .mockResolvedValueOnce(
        rangedResponse(new Uint8Array([0x61, 0xc3]), {
          headers: { "content-range": "bytes 0-1/2" },
        }),
      );
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      inspectStoredObject({
        path: randomUUID(),
        reservedSizeBytes: 2,
        contentType: "text/plain",
      }),
    ).resolves.toEqual({ status: "type-mismatch" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("accepts a multibyte sequence split at the 4096-byte probe cut when the object is larger", async () => {
    const probe = new Uint8Array(4096).fill(0x61);
    probe[4095] = 0xc3;
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        headResponse({
          "content-length": "4097",
          "content-type": "text/plain",
        }),
      )
      .mockResolvedValueOnce(
        rangedResponse(probe, {
          headers: { "content-range": "bytes 0-4095/4097" },
        }),
      );
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      inspectStoredObject({
        path: randomUUID(),
        reservedSizeBytes: 4097,
        contentType: "text/plain",
      }),
    ).resolves.toEqual({ status: "ok", sizeBytes: 4097 });
    const rangedCall = fetchMock.mock.calls[1];
    expect((rangedCall[1] as RequestInit).headers).toEqual({
      Range: "bytes=0-4095",
    });
  });

  it("rejects a ranged GET that ignores Range with HTTP 200 without reading the body", async () => {
    const arrayBuffer = vi.fn(
      async () =>
        new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).buffer,
    );
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        headResponse({ "content-length": "8", "content-type": "image/png" }),
      )
      .mockResolvedValueOnce({
        status: 200,
        ok: true,
        headers: new Headers({ "content-range": "bytes 0-7/8" }),
        arrayBuffer,
      } as unknown as Response);
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      inspectStoredObject({
        path: randomUUID(),
        reservedSizeBytes: 8,
        contentType: "image/png",
      }),
    ).rejects.toThrow(/ranged GET.*HTTP 200/i);
    expect(arrayBuffer).not.toHaveBeenCalled();
  });

  it.each([
    ["missing", {}],
    ["mismatched", { "content-range": "bytes 0-4095/5000" }],
  ])(
    "rejects a 206 ranged GET with a %s Content-Range before reading the body",
    async (_label, headers) => {
      const arrayBuffer = vi.fn(
        async () => new Uint8Array(4096).fill(0x61).buffer,
      );
      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce(
          headResponse({
            "content-length": "4097",
            "content-type": "text/plain",
          }),
        )
        .mockResolvedValueOnce({
          status: 206,
          ok: true,
          headers: new Headers(headers),
          arrayBuffer,
        } as unknown as Response);
      vi.stubGlobal("fetch", fetchMock);

      await expect(
        inspectStoredObject({
          path: randomUUID(),
          reservedSizeBytes: 4097,
          contentType: "text/plain",
        }),
      ).rejects.toThrow(/Content-Range/i);
      expect(arrayBuffer).not.toHaveBeenCalled();
    },
  );
});
