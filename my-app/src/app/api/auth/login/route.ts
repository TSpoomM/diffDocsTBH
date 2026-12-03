import { NextResponse } from "next/server";
import { errorResponse } from "@/lib/server/apiError";
import { authService, InvalidLoginInputError } from "@/core/services/server/auth.service";
import { authSessionService } from "@/lib/server/authSession";
import { loginRateLimiter } from "@/lib/server/loginRateLimit";

export const runtime = "nodejs";

class LoginRoute {
  async post(request: Request) {
    try {
      const payload: unknown = await request.json();
      const userInv = payload && typeof payload === "object" && "userInv" in payload && typeof payload.userInv === "string"
        ? payload.userInv.trim() : "";
      if (userInv) {
        const forwardedFor = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
        // The ingress proxy must replace this header. The global bucket also limits
        // requests when no trustworthy client address is available.
        const source = forwardedFor && /^[0-9a-fA-F:.]{1,45}$/.test(forwardedFor) ? forwardedFor : undefined;
        const retryAfter = await loginRateLimiter.consume(userInv, source);
        if (retryAfter > 0) {
          return NextResponse.json(
            { message: "ลองเข้าสู่ระบบบ่อยเกินไป กรุณารอสักครู่" },
            { status: 429, headers: { "Retry-After": String(retryAfter) } },
          );
        }
      }
      const identity = await authService.login(payload);
      if (!identity) {
        return NextResponse.json({ message: "ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง" }, { status: 401 });
      }

      const response = NextResponse.json({ data: identity, message: "เข้าสู่ระบบสำเร็จ" });
      authSessionService.setCookie(response, identity);
      await loginRateLimiter.clear(userInv);
      return response;
    } catch (error) {
      if (error instanceof InvalidLoginInputError) {
        return NextResponse.json({ message: error.message }, { status: 400 });
      }
      return errorResponse("POST /api/auth/login", error, "เข้าสู่ระบบไม่สำเร็จ กรุณาลองใหม่อีกครั้ง", 500);
    }
  }
}

const loginRoute = new LoginRoute();

export async function POST(request: Request) {
  return loginRoute.post(request);
}
