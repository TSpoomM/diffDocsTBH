import { UserFacingError } from "@/core/errors/userFacingError";
import { RuleSetNotFoundError, ruleSetService } from "@/core/services/server/ruleSet.service";
import { adminAuthService } from "@/lib/server/adminAuth";
import { errorResponse } from "@/lib/server/apiError";

export const runtime = "nodejs";

/**
 * Rules set once per carrier or customer. Everyone signed in reads them (the compare page ticks them);
 * only admins save or remove them, so the people checking BLs cannot change them by mistake. Each change is logged.
 */
class RuleSetsRoute {
  private failure(label: string, error: unknown, fallback: string) {
    const status = error instanceof RuleSetNotFoundError ? 404 : error instanceof UserFacingError ? 400 : 500;
    return errorResponse(label, error, fallback, status);
  }

  private static signIn() {
    return Response.json({ message: "กรุณาเข้าสู่ระบบ" }, { status: 401 });
  }

  private static adminOnly() {
    return Response.json({ message: "เฉพาะผู้ดูแลระบบเท่านั้นที่ตั้งกฎประจำได้" }, { status: 403 });
  }

  async get(request: Request) {
    try {
      if (!(await adminAuthService.getAccess(request)).userId) return RuleSetsRoute.signIn();
      return Response.json({ data: await ruleSetService.list() });
    } catch (error) {
      return this.failure("GET /api/rule-sets", error, "โหลดกฎประจำไม่สำเร็จ");
    }
  }

  async post(request: Request) {
    try {
      const { userId, isAdmin } = await adminAuthService.getAccess(request);
      if (!userId) return RuleSetsRoute.signIn();
      if (!isAdmin) return RuleSetsRoute.adminOnly();
      const set = await ruleSetService.save(await request.json(), userId);
      return Response.json({ data: set, message: `บันทึกกฎประจำของ ${set.name} แล้ว` });
    } catch (error) {
      return this.failure("POST /api/rule-sets", error, "บันทึกกฎประจำไม่สำเร็จ");
    }
  }

  async delete(request: Request) {
    try {
      const { userId, isAdmin } = await adminAuthService.getAccess(request);
      if (!userId) return RuleSetsRoute.signIn();
      if (!isAdmin) return RuleSetsRoute.adminOnly();
      const set = await ruleSetService.remove(await request.json(), userId);
      return Response.json({ data: set, message: `ลบกฎประจำของ ${set.name} แล้ว` });
    } catch (error) {
      return this.failure("DELETE /api/rule-sets", error, "ลบกฎประจำไม่สำเร็จ");
    }
  }
}

const ruleSetsRoute = new RuleSetsRoute();

export async function GET(request: Request) {
  return ruleSetsRoute.get(request);
}

export async function POST(request: Request) {
  return ruleSetsRoute.post(request);
}

export async function DELETE(request: Request) {
  return ruleSetsRoute.delete(request);
}
