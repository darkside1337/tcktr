import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { isIP } from "node:net";
import { DEMO_PERSONAS, type DemoPersonaKey } from "@/features/demo/domain";

const DEMO_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export function generateDemoAssignmentToken(): string {
  return randomBytes(32).toString("base64url");
}

export function isValidDemoAssignmentToken(token: string): boolean {
  return DEMO_TOKEN_PATTERN.test(token);
}

function sha256Hex(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export function hashDemoToken(token: string): string {
  return sha256Hex(token);
}

export function hashDemoIp(ipAddress: string): string {
  return sha256Hex(ipAddress);
}

export function isDemoPersonaKey(value: unknown): value is DemoPersonaKey {
  return (
    typeof value === "string" &&
    (DEMO_PERSONAS as readonly string[]).includes(value)
  );
}

function firstValidIp(header: string | null): string | null {
  if (!header) return null;
  for (const part of header.split(",")) {
    const candidate = part.trim();
    if (candidate && isIP(candidate) !== 0) return candidate;
  }
  return null;
}

export function deriveClientIp(request: Request): string {
  const forwarded = firstValidIp(request.headers.get("x-forwarded-for"));
  if (forwarded) return forwarded;
  const realIp = firstValidIp(request.headers.get("x-real-ip"));
  if (realIp) return realIp;
  return "unknown";
}

export function isSameOriginDemoRequest(request: Request): boolean {
  let expectedOrigin: string;
  try {
    expectedOrigin = new URL(request.url).origin;
  } catch {
    return false;
  }
  const origin = request.headers.get("origin");
  const fetchSite = request.headers.get("sec-fetch-site");
  if (origin === null && fetchSite === null) return false;
  if (fetchSite !== null && fetchSite !== "same-origin") return false;
  if (origin !== null && origin !== "null") {
    return origin === expectedOrigin;
  }
  // Browser form POSTs protected by Referrer-Policy: no-referrer send
  // Origin: null; the same-origin Sec-Fetch-Site signal is the evidence.
  return fetchSite === "same-origin";
}

export async function parseDemoPersona(
  request: Request,
): Promise<DemoPersonaKey | null> {
  const contentType = request.headers.get("content-type")?.toLowerCase() ?? "";
  if (contentType.includes("application/json")) {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return null;
    }
    if (typeof body !== "object" || body === null || Array.isArray(body)) {
      return null;
    }
    const persona = (body as { persona?: unknown }).persona;
    return isDemoPersonaKey(persona) ? persona : null;
  }
  if (contentType.includes("multipart/form-data")) {
    try {
      const form = await request.formData();
      const persona = form.get("persona");
      return isDemoPersonaKey(persona) ? persona : null;
    } catch {
      return null;
    }
  }
  try {
    const text = await request.text();
    const persona = new URLSearchParams(text).get("persona");
    return isDemoPersonaKey(persona) ? persona : null;
  } catch {
    return null;
  }
}
