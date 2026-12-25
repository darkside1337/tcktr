import { isDemoEnabled } from "@/lib/demo/config";
import { logError } from "@/lib/observability/logger";
import { parseCookieHeader } from "@/features/demo/server/cookies";
import {
  deriveClientIp,
  isSameOriginDemoRequest,
} from "@/features/demo/server/request";
import {
  demoJson,
  demoMethodNotAllowed,
  demoNotFound,
  demoRedirect,
} from "@/features/demo/server/route";
import { startDemoAssignment } from "@/features/demo/server/service";

export const dynamic = "force-dynamic";

export function GET(_request?: Request) {
  return demoMethodNotAllowed();
}

export function PUT(_request?: Request) {
  return demoMethodNotAllowed();
}

export function PATCH(_request?: Request) {
  return demoMethodNotAllowed();
}

export function DELETE(_request?: Request) {
  return demoMethodNotAllowed();
}

export async function POST(request: Request) {
  if (!isDemoEnabled()) {
    return demoNotFound();
  }
  if (!isSameOriginDemoRequest(request)) {
    return demoJson(403, { error: "Forbidden" });
  }
  try {
    const existingCookies = parseCookieHeader(request.headers.get("cookie"));
    const result = await startDemoAssignment({
      ip: deriveClientIp(request),
      existingCookies,
    });
    if (result.status === "busy") {
      return demoRedirect(result.location);
    }
    return demoRedirect(result.location, result.cookies);
  } catch (error) {
    await logError("api.demo.start.failed", error, {
      route: "/api/demo/start",
    });
    return demoJson(500, { error: "Internal server error" });
  }
}
