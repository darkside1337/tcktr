import {
  parseCookieHeader,
  readRequestCookie,
  DEMO_ASSIGNMENT_COOKIE,
} from "@/features/demo/server/cookies";
import {
  demoMethodNotAllowed,
  demoRedirect,
  withDemoRoute,
} from "@/features/demo/server/route";
import { exitDemoAssignment } from "@/features/demo/server/service";

export const dynamic = "force-dynamic";

export const GET = demoMethodNotAllowed;
export const PUT = demoMethodNotAllowed;
export const PATCH = demoMethodNotAllowed;
export const DELETE = demoMethodNotAllowed;

export const POST = withDemoRoute(
  { event: "api.demo.exit.failed", route: "/demo/api/exit" },
  async (request) => {
    const existingCookies = parseCookieHeader(request.headers.get("cookie"));
    const token = readRequestCookie(existingCookies, DEMO_ASSIGNMENT_COOKIE);
    const result = await exitDemoAssignment({
      token,
      existingCookies,
    });
    return demoRedirect(result.location, result.cookies);
  },
);
