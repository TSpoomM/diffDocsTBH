import { customerProfileService } from "@/core/services/server/customerProfile.service";
import { adminAuthService } from "@/lib/server/adminAuth";
import { errorResponse } from "@/lib/server/apiError";

export const runtime = "nodejs";

/** Who created, edited or deleted customer check lists. Anyone signed in may read it, like the lists themselves. */
class CustomerProfileHistoryRoute {
  async get(request: Request) {
    try {
      const access = await adminAuthService.getAccess(request);
      if (!access.userId) return Response.json({ message: "กรุณาเข้าสู่ระบบ" }, { status: 401 });
      const { searchParams } = new URL(request.url);
      return Response.json({ data: await customerProfileService.history(searchParams.get("profileId"), searchParams.get("limit")) });
    } catch (error) {
      return errorResponse("GET /api/customer-profiles/history", error, "โหลดประวัติไม่สำเร็จ");
    }
  }
}

const customerProfileHistoryRoute = new CustomerProfileHistoryRoute();

export async function GET(request: Request) {
  return customerProfileHistoryRoute.get(request);
}
