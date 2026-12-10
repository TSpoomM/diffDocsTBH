import { UserFacingError } from "@/core/errors/userFacingError";
import { sampleLibraryService, SamplesUnavailableError } from "@/core/services/server/sampleLibrary.service";
import { adminAuthService } from "@/lib/server/adminAuth";
import { errorResponse } from "@/lib/server/apiError";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * The confidential sample jobs on this machine, for testing by hand: GET lists them, GET ?file=<path> serves
 * one PDF. Signed-in users only, and off in production (see SampleLibraryService).
 */
class SamplesRoute {
  async get(request: Request) {
    try {
      if (!(await adminAuthService.getAccess(request)).userId) return Response.json({ message: "กรุณาเข้าสู่ระบบ" }, { status: 401 });
      const file = new URL(request.url).searchParams.get("file");
      if (!file) return Response.json({ data: sampleLibraryService.list() });
      const { bytes, fileName } = sampleLibraryService.read(file);
      return new Response(new Uint8Array(bytes), { headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(fileName)}`,
        "Cache-Control": "no-store",
      } });
    } catch (error) {
      const status = error instanceof SamplesUnavailableError ? 404 : error instanceof UserFacingError ? 400 : 500;
      return errorResponse("GET /api/samples", error, "โหลดไฟล์ตัวอย่างไม่สำเร็จ", status);
    }
  }
}

const samplesRoute = new SamplesRoute();

export async function GET(request: Request) {
  return samplesRoute.get(request);
}
