import { NextResponse } from "next/server";
import { authSessionService } from "@/lib/server/authSession";
import { hrkpisSessionService } from "@/lib/server/hrkpisSession";

class LogoutRoute {
  async post() {
    const response = NextResponse.json({ message: "ออกจากระบบแล้ว" });
    authSessionService.clearCookie(response);
    response.cookies.set(hrkpisSessionService.getCookieName(), "", {
      expires: new Date(0),
      path: process.env.PHP_SESSION_COOKIE_PATH || "/",
      domain: process.env.PHP_SESSION_COOKIE_DOMAIN || undefined,
    });
    return response;
  }
}

const logoutRoute = new LogoutRoute();

export async function POST() {
  return logoutRoute.post();
}
