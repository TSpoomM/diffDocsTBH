import { NextRequest, NextResponse } from "next/server";
import { describe, expect, it } from "vitest";
import { authSessionService } from "@/lib/server/authSession";
import { APP_SESSION_COOKIE_NAME } from "@/lib/server/sessionCookieNames";
import { proxy } from "./proxy";

describe("page authorization", () => {
  it("redirects when a session cookie is forged", async () => {
    const request = new NextRequest("http://localhost/compare", {
      headers: { cookie: `${APP_SESSION_COOKIE_NAME}=forged` },
    });
    const response = await proxy(request);
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("http://localhost/login");
  });

  it("redirects when a cookie contains invalid percent encoding", async () => {
    const request = new NextRequest("http://localhost/compare", {
      headers: { cookie: `${APP_SESSION_COOKIE_NAME}=%` },
    });
    const response = await proxy(request);
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("http://localhost/login");
  });

  it("accepts a signed, unexpired app session", async () => {
    const issued = NextResponse.json({});
    authSessionService.setCookie(issued, { userInv: "employee", empId: "42" });
    const value = issued.cookies.get(APP_SESSION_COOKIE_NAME)!.value;
    const request = new NextRequest("http://localhost/compare", {
      headers: { cookie: `${APP_SESSION_COOKIE_NAME}=${value}` },
    });
    expect((await proxy(request)).status).toBe(200);
  });
});
