import { isDemoEnabled } from "@/lib/demo/config";
import { logError } from "@/lib/observability/logger";
import {
  parseCookieHeader,
  readRequestCookie,
  DEMO_ASSIGNMENT_COOKIE,
} from "@/features/demo/server/cookies";
import {
  isSameOriginDemoRequest,
  parseDemoSwitchRequest,
} from "@/features/demo/server/request";
import {
  demoJson,
  demoMethodNotAllowed,
  demoNotFound,
  demoRedirect,
} from "@/features/demo/server/route";
import { switchDemoPersona } from "@/features/demo/server/service";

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
  const parsed = await parseDemoSwitchRequest(request);
  if (!parsed.ok) {
    return demoJson(400, {
      error: parsed.field === "intent" ? "Invalid intent" : "Invalid persona",
    });
  }
  const { persona, intent } = parsed.value;
  try {
    const existingCookies = parseCookieHeader(request.headers.get("cookie"));
    const token = readRequestCookie(existingCookies, DEMO_ASSIGNMENT_COOKIE);
    const result = await switchDemoPersona({
      token,
      persona,
      ...(intent === undefined ? {} : { intent }),
      existingCookies,
    });
    if (result.status === "expired") {
      return demoRedirect(result.location);
    }
    return demoRedirect(result.location, result.cookies);
  } catch (error) {
    await logError("api.demo.switch.failed", error, {
      route: "/api/demo/switch",
    });
    return demoJson(500, { error: "Internal server error" });
  }
}
