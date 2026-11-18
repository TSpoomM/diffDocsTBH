import { UserFacingError } from "@/core/errors/userFacingError";
import { CustomerProfileNotFoundError, customerProfileService } from "@/core/services/server/customerProfile.service";
import { adminAuthService } from "@/lib/server/adminAuth";
import { clientMessage, logUnexpected } from "@/lib/server/apiError";

export const runtime = "nodejs";

/** Customer check lists: anyone signed in reads them on the compare page; admins edit them. */
class CustomerProfilesRoute {
  /** Invalid input and missing profiles are the caller's to fix; anything else is a server fault. */
  private failure(label: string, error: unknown, fallback: string) {
    logUnexpected(label, error);
    const status = error instanceof CustomerProfileNotFoundError ? 404 : error instanceof UserFacingError ? 400 : 500;
    return Response.json({ message: clientMessage(error, fallback) }, { status });
  }

  async get(request: Request) {
    try {
      const access = await adminAuthService.getAccess(request);
      if (!access.userId) return Response.json({ message: "กรุณาเข้าสู่ระบบ" }, { status: 401 });
      return Response.json({ data: await customerProfileService.list() });
    } catch (error) {
      return this.failure("GET /api/customer-profiles", error, "โหลดรายการตรวจของลูกค้าไม่สำเร็จ");
    }
  }

  async post(request: Request) {
    try {
      const access = await adminAuthService.getAccess(request);
      if (!access.isAdmin) return Response.json({ message: "เฉพาะ Admin เท่านั้น" }, { status: 403 });
      const profile = await customerProfileService.save(await request.json(), access.userId);
      return Response.json({ data: profile, message: "บันทึกรายการตรวจเรียบร้อยแล้ว" });
    } catch (error) {
      return this.failure("POST /api/customer-profiles", error, "บันทึกรายการตรวจไม่สำเร็จ");
    }
  }

  async delete(request: Request) {
    try {
      const access = await adminAuthService.getAccess(request);
      if (!access.isAdmin) return Response.json({ message: "เฉพาะ Admin เท่านั้น" }, { status: 403 });
      const profile = await customerProfileService.remove(await request.json(), access.userId);
      return Response.json({ data: profile, message: "ลบรายการตรวจเรียบร้อยแล้ว" });
    } catch (error) {
      return this.failure("DELETE /api/customer-profiles", error, "ลบรายการตรวจไม่สำเร็จ");
    }
  }
}

const customerProfilesRoute = new CustomerProfilesRoute();

export async function GET(request: Request) {
  return customerProfilesRoute.get(request);
}

export async function POST(request: Request) {
  return customerProfilesRoute.post(request);
}

export async function DELETE(request: Request) {
  return customerProfilesRoute.delete(request);
}
