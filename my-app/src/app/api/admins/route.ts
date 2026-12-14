import { adminService, InvalidAdminInputError } from "@/core/services/server/admin.service";
import { errorResponse } from "@/lib/server/apiError";
import { adminAuthService } from "@/lib/server/adminAuth";
import { LastSuperAdminError } from "@/core/errors/lastSuperAdminError";
import { SuperAdminRequiredError } from "@/core/errors/superAdminRequiredError";
import { SelfRoleChangeError } from "@/core/errors/selfRoleChangeError";

export const runtime = "nodejs";

class AdminsRoute {
  async get(request: Request) {
    try {
      const access = await adminAuthService.requireAdmin(request);
      if (!access.isSuperAdmin) {
        return Response.json({ message: "เฉพาะ Super Admin เท่านั้น" }, { status: 403 });
      }

      return Response.json({ data: await adminService.list() });
    } catch (error) {
      return errorResponse("GET /api/admins", error, "โหลดรายชื่อ admin ไม่สำเร็จ", 500);
    }
  }

  async post(request: Request) {
    try {
      const access = await adminAuthService.requireAdmin(request);
      if (!access.isSuperAdmin) {
        return Response.json({ message: "เฉพาะ Super Admin เท่านั้น" }, { status: 403 });
      }

      const admin = await adminService.save(await request.json(), access.userId);

      return Response.json({ data: admin, message: "บันทึก admin เรียบร้อยแล้ว" }, { status: 201 });
    } catch (error) {
      if (error instanceof SuperAdminRequiredError) {
        return Response.json({ message: error.message }, { status: 403 });
      }
      if (error instanceof InvalidAdminInputError || error instanceof LastSuperAdminError
        || error instanceof SelfRoleChangeError) {
        return Response.json({ message: error.message }, { status: 400 });
      }

      return errorResponse("POST /api/admins", error, "บันทึก admin ไม่สำเร็จ", 500);
    }
  }

  async delete(request: Request) {
    try {
      const access = await adminAuthService.requireAdmin(request);
      if (!access.isSuperAdmin) {
        return Response.json({ message: "เฉพาะ Super Admin เท่านั้น" }, { status: 403 });
      }

      const admin = await adminService.remove(await request.json(), access.userId);
      if (!admin) {
        return Response.json({ message: "ไม่พบ admin ที่ต้องการลบ" }, { status: 404 });
      }

      return Response.json({ data: admin, message: "ลบ admin เรียบร้อยแล้ว" });
    } catch (error) {
      if (error instanceof SuperAdminRequiredError) {
        return Response.json({ message: error.message }, { status: 403 });
      }
      if (error instanceof InvalidAdminInputError || error instanceof LastSuperAdminError
        || error instanceof SelfRoleChangeError) {
        return Response.json({ message: error.message }, { status: 400 });
      }

      return errorResponse("DELETE /api/admins", error, "ลบ admin ไม่สำเร็จ", 500);
    }
  }
}

const adminsRoute = new AdminsRoute();

export async function GET(request: Request) {
  return adminsRoute.get(request);
}

export async function POST(request: Request) {
  return adminsRoute.post(request);
}

export async function DELETE(request: Request) {
  return adminsRoute.delete(request);
}
