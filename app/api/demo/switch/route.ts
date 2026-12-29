import {
  parseCookieHeader,
  readRequestCookie,
  DEMO_ASSIGNMENT_COOKIE,
} from "@/features/demo/server/cookies";
import { parseDemoSwitchRequest } from "@/features/demo/server/request";
import {
  demoJson,
  demoMethodNotAllowed,
  demoRedirect,
  withDemoRoute,
} from "@/features/demo/server/route";
import { switchDemoPersona } from "@/features/demo/server/service";

export const dynamic = "force-dynamic";

export const GET = demoMethodNotAllowed;
export const PUT = demoMethodNotAllowed;
export const PATCH = demoMethodNotAllowed;
export const DELETE = demoMethodNotAllowed;

export const POST = withDemoRoute(
  { event: "api.demo.switch.failed", route: "/api/demo/switch" },
  async (request) => {
    const parsed = await parseDemoSwitchRequest(request);
    if (!parsed.ok) {
      return demoJson(400, {
        error: parsed.field === "intent" ? "Invalid intent" : "Invalid persona",
      });
    }
    const { persona, intent } = parsed.value;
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
  },
);
