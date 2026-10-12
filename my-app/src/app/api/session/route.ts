import { NextRequest, NextResponse } from "next/server";
import { authSessionService } from "@/lib/server/authSession";
import { adminAuthService } from "@/lib/server/adminAuth";
import { requestCurrentUserService } from "@/lib/server/requestCurrentUser";

class SessionRoute {
  async get(request: NextRequest) {
    const resolved = await requestCurrentUserService.resolve(request);
    if (!resolved) {
      const response = NextResponse.json({ authenticated: false }, { status: 401 });
      if (request.cookies.has(authSessionService.getCookieName())) authSessionService.clearCookie(response);
      return response;
    }

    const { session } = resolved;
    const role = await adminAuthService.getUserRole(session.empId);
    const response = NextResponse.json({
      authenticated: true,
      ...session,
      user: { role: role ?? "user" },
    });
    if (resolved.source === "app" && resolved.appSession) {
      authSessionService.renewCookie(response, resolved.appSession);
    }
    return response;
  }
}

const sessionRoute = new SessionRoute();

export async function GET(request: NextRequest) {
  return sessionRoute.get(request);
}
