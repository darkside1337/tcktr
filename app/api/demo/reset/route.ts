import {
  parseCookieHeader,
  readRequestCookie,
  DEMO_ASSIGNMENT_COOKIE,
} from "@/features/demo/server/cookies";
import { deriveClientIp } from "@/features/demo/server/request";
import {
  demoMethodNotAllowed,
  demoRedirect,
  withDemoRoute,
} from "@/features/demo/server/route";
import { resetDemoAssignment } from "@/features/demo/server/service";

export const dynamic = "force-dynamic";

export const GET = demoMethodNotAllowed;
export const PUT = demoMethodNotAllowed;
export const PATCH = demoMethodNotAllowed;
export const DELETE = demoMethodNotAllowed;

export const POST = withDemoRoute(
  { event: "api.demo.reset.failed", route: "/api/demo/reset" },
  async (request) => {
    const existingCookies = parseCookieHeader(request.headers.get("cookie"));
    const token = readRequestCookie(existingCookies, DEMO_ASSIGNMENT_COOKIE);
    const result = await resetDemoAssignment({
      token,
      ip: deriveClientIp(request),
      existingCookies,
    });
    if (result.status !== "started") {
      return demoRedirect(result.location);
    }
    return demoRedirect(result.location, result.cookies);
  },
);
