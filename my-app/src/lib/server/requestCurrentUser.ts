// Server-only: resolve the verified app or legacy PHP session in one place.
import { devAuthService, isDevAuthBypassEnabled } from "./devAuth";
import { authSessionService, type AppSessionPayload } from "./authSession";
import { hrkpisSessionService } from "./hrkpisSession";
import type { HrkpisSession } from "@/core/models/auth";

export type ResolvedSession = {
  source: "app" | "php" | "dev";
  session: HrkpisSession;
  appSession?: AppSessionPayload;
};

export class RequestCurrentUserService {
  private parseCookie(cookieHeader: string, name: string): string | undefined {
    const prefix = `${name}=`;
    const match = cookieHeader
      .split(";")
      .map((part) => part.trim())
      .find((part) => part.startsWith(prefix));
    if (!match) return undefined;
    try {
      return decodeURIComponent(match.slice(prefix.length));
    } catch {
      return undefined;
    }
  }

  async resolve(request: Request): Promise<ResolvedSession | null> {
    if (isDevAuthBypassEnabled) return { source: "dev", session: devAuthService.getSession() };

    const cookieHeader = request.headers.get("cookie") || "";
    const appSessionValue = this.parseCookie(cookieHeader, authSessionService.getCookieName());
    const appSession = authSessionService.readFromCookieValue(appSessionValue);
    if (appSession) {
      const empId = appSession.empId || appSession.userInv;
      return {
        source: "app",
        session: { userId: empId, empId, userInv: appSession.userInv },
        appSession,
      };
    }

    const sessionId = this.parseCookie(cookieHeader, hrkpisSessionService.getCookieName());
    const session = await hrkpisSessionService.readSession(sessionId);
    return session ? { source: "php", session } : null;
  }

  async getCurrentUserId(request: Request): Promise<string> {
    return (await this.resolve(request))?.session.empId || "";
  }

  async requireCurrentUserId(request: Request): Promise<string> {
    const userId = await this.getCurrentUserId(request);
    if (!userId) throw new Error("UNAUTHENTICATED");
    return userId;
  }
}

export const requestCurrentUserService = new RequestCurrentUserService();
