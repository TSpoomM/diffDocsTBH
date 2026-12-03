import { adminAuthService } from "@/lib/server/adminAuth";
import { errorResponse } from "@/lib/server/apiError";
import { employeeService } from "@/core/services/server/employee.service";

export const runtime = "nodejs";

class EmployeesRoute {
  async get(request: Request) {
    try {
      const access = await adminAuthService.requireAdmin(request);
      if (!access.isSuperAdmin) {
        return Response.json({ message: "เฉพาะ Super Admin เท่านั้น" }, { status: 403 });
      }

      return Response.json({ data: await employeeService.listOptions() });
    } catch (error) {
      return errorResponse("GET /api/employees", error, "โหลดรายชื่อพนักงานไม่สำเร็จ", 500);
    }
  }
}

const employeesRoute = new EmployeesRoute();

export async function GET(request: Request) {
  return employeesRoute.get(request);
}
