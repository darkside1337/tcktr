import { parseCookieHeader } from "@/features/demo/server/cookies";
import { deriveClientIp } from "@/features/demo/server/request";
import {
  demoMethodNotAllowed,
  demoRedirect,
  withDemoRoute,
} from "@/features/demo/server/route";
import { startDemoAssignment } from "@/features/demo/server/service";

export const dynamic = "force-dynamic";

export const GET = demoMethodNotAllowed;
export const PUT = demoMethodNotAllowed;
export const PATCH = demoMethodNotAllowed;
export const DELETE = demoMethodNotAllowed;

export const POST = withDemoRoute(
  { event: "api.demo.start.failed", route: "/api/demo/start" },
  async (request) => {
    const existingCookies = parseCookieHeader(request.headers.get("cookie"));
    const result = await startDemoAssignment({
      ip: deriveClientIp(request),
      existingCookies,
    });
    if (result.status === "busy") {
      return demoRedirect(result.location);
    }
    return demoRedirect(result.location, result.cookies);
  },
);
