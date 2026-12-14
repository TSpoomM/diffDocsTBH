import { NextResponse, type NextRequest } from "next/server";
import { isDevAuthBypassEnabled } from "@/lib/server/devAuth";
import { requestCurrentUserService } from "@/lib/server/requestCurrentUser";

export async function proxy(request: NextRequest) {
  const url = request.nextUrl.clone();

  if (isDevAuthBypassEnabled) {
    if (url.pathname === "/login") {
      url.pathname = "/compare";
      url.search = "";
      return NextResponse.redirect(url);
    }
    return NextResponse.next();
  }

  if (url.pathname === "/login") return NextResponse.next();
  if (await requestCurrentUserService.getCurrentUserId(request)) {
    return NextResponse.next();
  }
  url.pathname = "/login";
  url.search = "";
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico|.*\\..*).*)"],
};
