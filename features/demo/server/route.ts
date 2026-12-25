import "server-only";
import { NextResponse } from "next/server";
import type { DemoCookieWrite } from "./cookies";

export const DEMO_NO_STORE = { "Cache-Control": "no-store" } as const;

export function demoJson(status: number, body: unknown): NextResponse {
  return NextResponse.json(body, {
    status,
    headers: { ...DEMO_NO_STORE },
  });
}

export function demoEmpty(
  status: number,
  headers: Record<string, string> = {},
): NextResponse {
  return new NextResponse(null, {
    status,
    headers: { ...DEMO_NO_STORE, ...headers },
  });
}

export function demoNotFound(): NextResponse {
  return demoEmpty(404);
}

export function demoMethodNotAllowed(): NextResponse {
  return demoEmpty(405, { Allow: "POST" });
}

export function demoRedirect(
  location: string,
  cookies: readonly DemoCookieWrite[] = [],
): NextResponse {
  const response = new NextResponse(null, {
    status: 303,
    headers: { ...DEMO_NO_STORE, Location: location },
  });
  for (const cookie of cookies) {
    response.cookies.set(cookie.name, cookie.value, cookie.options);
  }
  return response;
}
