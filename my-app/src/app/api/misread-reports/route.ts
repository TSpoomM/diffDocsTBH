import { UserFacingError } from "@/core/errors/userFacingError";
import { MisreadReportNotFoundError, misreadReportService } from "@/core/services/server/misreadReport.service";
import { adminAuthService } from "@/lib/server/adminAuth";
import { errorResponse } from "@/lib/server/apiError";

export const runtime = "nodejs";

/**
 * Checks reported as read wrongly. Anyone signed in reports one; admins list them, download one with
 * its documents (?id=) to replay as a test, and mark them resolved. Each change is logged.
 */
class MisreadReportsRoute {
  private failure(label: string, error: unknown, fallback: string) {
    const status = error instanceof MisreadReportNotFoundError ? 404 : error instanceof UserFacingError ? 400 : 500;
    return errorResponse(label, error, fallback, status);
  }

  private static signIn() {
    return Response.json({ message: "กรุณาเข้าสู่ระบบ" }, { status: 401 });
  }

  private static adminOnly() {
    return Response.json({ message: "เฉพาะ admin เท่านั้น" }, { status: 403 });
  }

  async get(request: Request) {
    try {
      const access = await adminAuthService.getAccess(request);
      if (!access.userId) return MisreadReportsRoute.signIn();
      if (!access.isAdmin) return MisreadReportsRoute.adminOnly();
      const id = new URL(request.url).searchParams.get("id");
      return Response.json({ data: id ? await misreadReportService.get(id) : await misreadReportService.list() });
    } catch (error) {
      return this.failure("GET /api/misread-reports", error, "โหลดรายงานไม่สำเร็จ");
    }
  }

  async post(request: Request) {
    try {
      const { userId } = await adminAuthService.getAccess(request);
      if (!userId) return MisreadReportsRoute.signIn();
      const report = await misreadReportService.create(await request.json(), userId);
      return Response.json({ data: report, message: "ส่งรายงานแล้ว ขอบคุณครับ" });
    } catch (error) {
      return this.failure("POST /api/misread-reports", error, "ส่งรายงานไม่สำเร็จ");
    }
  }

  async put(request: Request) {
    try {
      const access = await adminAuthService.getAccess(request);
      if (!access.userId) return MisreadReportsRoute.signIn();
      if (!access.isAdmin) return MisreadReportsRoute.adminOnly();
      const report = await misreadReportService.setResolved(await request.json(), access.userId);
      return Response.json({ data: report, message: report.resolved ? "ปิดรายงานแล้ว" : "เปิดรายงานอีกครั้งแล้ว" });
    } catch (error) {
      return this.failure("PUT /api/misread-reports", error, "แก้สถานะรายงานไม่สำเร็จ");
    }
  }
}

const misreadReportsRoute = new MisreadReportsRoute();

export async function GET(request: Request) {
  return misreadReportsRoute.get(request);
}

export async function POST(request: Request) {
  return misreadReportsRoute.post(request);
}

export async function PUT(request: Request) {
  return misreadReportsRoute.put(request);
}
