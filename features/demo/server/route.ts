import "server-only";
import { NextResponse } from "next/server";
import { isDemoEnabled } from "@/lib/demo/config";
import { logError } from "@/lib/observability/logger";
import type { DemoCookieWrite } from "./cookies";
import { isSameOriginDemoRequest } from "./request";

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

export function demoMethodNotAllowed(_request?: Request): NextResponse {
  return demoEmpty(405, { Allow: "POST" });
}

type DemoRouteOptions = {
  event: string;
  route: string;
};

export function withDemoRoute(
  options: DemoRouteOptions,
  handler: (request: Request) => Response | Promise<Response>,
): (request: Request) => Promise<Response> {
  return async (request) => {
    if (!isDemoEnabled()) {
      return demoNotFound();
    }
    if (!isSameOriginDemoRequest(request)) {
      return demoJson(403, { error: "Forbidden" });
    }
    try {
      return await handler(request);
    } catch (error) {
      await logError(options.event, error, { route: options.route });
      return demoJson(500, { error: "Internal server error" });
    }
  };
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
