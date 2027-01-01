import "server-only";
import type { CookieOptions } from "@supabase/ssr";
import {
  clearModeAuthCookies,
  secureAuthCookies,
  type AuthCookieWrite,
} from "@/lib/auth/cookies";
import { DEMO_LIMITS } from "@/features/demo/domain";

export const DEMO_ASSIGNMENT_COOKIE = "tcktr_demo_assignment";
export const DEMO_TOUR_COOKIE = "tcktr_demo_tour";

export type RequestCookiePair = {
  name: string;
  value: string;
};

export type DemoCookieWrite = {
  name: string;
  value: string;
  options: CookieOptions;
};

export function shouldUseSecureDemoCookies(): boolean {
  return secureAuthCookies();
}

export function parseCookieHeader(header: string | null): RequestCookiePair[] {
  if (!header) return [];
  const pairs: RequestCookiePair[] = [];
  for (const part of header.split(";")) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const index = trimmed.indexOf("=");
    if (index <= 0) continue;
    const name = trimmed.slice(0, index).trim();
    if (!name) continue;
    pairs.push({ name, value: trimmed.slice(index + 1).trim() });
  }
  return pairs;
}

export function readRequestCookie(
  cookies: readonly RequestCookiePair[],
  name: string,
): string | null {
  for (const cookie of cookies) {
    if (cookie.name === name) return cookie.value;
  }
  return null;
}

export function demoAssignmentCookie(token: string): DemoCookieWrite {
  return {
    name: DEMO_ASSIGNMENT_COOKIE,
    value: token,
    options: {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: DEMO_LIMITS.absoluteTtlSeconds,
      secure: shouldUseSecureDemoCookies(),
    },
  };
}

export function clearDemoAssignmentCookie(): DemoCookieWrite {
  return {
    name: DEMO_ASSIGNMENT_COOKIE,
    value: "",
    options: {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 0,
      expires: new Date(0),
      secure: shouldUseSecureDemoCookies(),
    },
  };
}

export function demoTourCookie(
  assignmentId: string,
  maxAgeSeconds: number,
): DemoCookieWrite {
  const maxAge = Number.isFinite(maxAgeSeconds)
    ? Math.max(1, Math.floor(maxAgeSeconds))
    : 1;
  return {
    name: DEMO_TOUR_COOKIE,
    value: `free:${assignmentId}`,
    options: {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge,
      secure: shouldUseSecureDemoCookies(),
    },
  };
}

export function clearDemoTourCookie(): DemoCookieWrite {
  return {
    name: DEMO_TOUR_COOKIE,
    value: "",
    options: {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 0,
      expires: new Date(0),
      secure: shouldUseSecureDemoCookies(),
    },
  };
}

export function readDemoTourMode(
  cookies: readonly RequestCookiePair[],
  assignmentId: string,
): { mode: "free" | "active"; clear: boolean } {
  const value = readRequestCookie(cookies, DEMO_TOUR_COOKIE);
  if (value === null) return { mode: "active", clear: false };
  if (value === `free:${assignmentId}`) return { mode: "free", clear: false };
  return { mode: "active", clear: true };
}

// Demo exit/login clears only the demo namespace's auth cookies (base, chunks
// and PKCE verifier); never real named cookies and never broad sb-* names.
export function clearDemoAuthCookies(
  existingCookies: readonly RequestCookiePair[] = [],
): AuthCookieWrite[] {
  return clearModeAuthCookies(
    "demo",
    existingCookies,
    shouldUseSecureDemoCookies(),
  );
}
