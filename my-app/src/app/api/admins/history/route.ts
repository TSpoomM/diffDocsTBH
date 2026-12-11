import { adminService } from "@/core/services/server/admin.service";
import { errorResponse } from "@/lib/server/apiError";
import { adminAuthService } from "@/lib/server/adminAuth";

export const runtime = "nodejs";

/** Who changed whose role and when, for the role page; Super Admins only, like the role list itself. */
class AdminHistoryRoute {
  async get(request: Request) {
    try {
      const access = await adminAuthService.getAccess(request);
      if (!access.isSuperAdmin) {
        return Response.json({ message: "เฉพาะ Super Admin เท่านั้น" }, { status: 403 });
      }
      return Response.json({ data: await adminService.history() });
    } catch (error) {
      return errorResponse("GET /api/admins/history", error, "โหลดประวัติการเปลี่ยนสิทธิ์ไม่สำเร็จ", 500);
    }
  }
}

const adminHistoryRoute = new AdminHistoryRoute();

export async function GET(request: Request) {
  return adminHistoryRoute.get(request);
}
