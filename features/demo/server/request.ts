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

function rightmostValidIp(header: string | null): string | null {
  if (!header) return null;
  const parts = header.split(",");
  for (let index = parts.length - 1; index >= 0; index -= 1) {
    const candidate = parts[index].trim();
    if (candidate && isIP(candidate) !== 0) return candidate;
  }
  return null;
}

const CLIENT_IP_HEADERS = [
  "x-vercel-forwarded-for",
  "x-forwarded-for",
  "x-real-ip",
] as const;

export function deriveClientIp(request: Request): string {
  for (const header of CLIENT_IP_HEADERS) {
    const ip = rightmostValidIp(request.headers.get(header));
    if (ip) return ip;
  }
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

export type DemoSwitchIntent = "mission";

export type DemoSwitchRequestParseResult =
  | { ok: true; value: { persona: DemoPersonaKey; intent?: DemoSwitchIntent } }
  | { ok: false; field: "persona" | "intent" };

function parseDemoSwitchFields(
  persona: unknown,
  intent: unknown,
): DemoSwitchRequestParseResult {
  if (!isDemoPersonaKey(persona)) {
    return { ok: false, field: "persona" };
  }
  if (intent === undefined || intent === null || intent === "") {
    return { ok: true, value: { persona } };
  }
  if (intent === "mission") {
    return { ok: true, value: { persona, intent } };
  }
  return { ok: false, field: "intent" };
}

export async function parseDemoSwitchRequest(
  request: Request,
): Promise<DemoSwitchRequestParseResult> {
  const contentType = request.headers.get("content-type")?.toLowerCase() ?? "";
  if (contentType.includes("application/json")) {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return { ok: false, field: "persona" };
    }
    if (typeof body !== "object" || body === null || Array.isArray(body)) {
      return { ok: false, field: "persona" };
    }
    const record = body as { persona?: unknown; intent?: unknown };
    return parseDemoSwitchFields(record.persona, record.intent);
  }
  if (contentType.includes("multipart/form-data")) {
    try {
      const form = await request.formData();
      return parseDemoSwitchFields(form.get("persona"), form.get("intent"));
    } catch {
      return { ok: false, field: "persona" };
    }
  }
  try {
    const text = await request.text();
    const fields = new URLSearchParams(text);
    return parseDemoSwitchFields(fields.get("persona"), fields.get("intent"));
  } catch {
    return { ok: false, field: "persona" };
  }
}

export async function parseDemoPersona(
  request: Request,
): Promise<DemoPersonaKey | null> {
  const parsed = await parseDemoSwitchRequest(request);
  return parsed.ok ? parsed.value.persona : null;
}
