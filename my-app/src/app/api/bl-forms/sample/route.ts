import { UserFacingError } from "@/core/errors/userFacingError";
import { BlFormNotFoundError, blFormService } from "@/core/services/server/blForm.service";
import { adminAuthService } from "@/lib/server/adminAuth";
import { errorResponse } from "@/lib/server/apiError";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * The sample SI and BL kept with a carrier template, so changing it opens the same pair again:
 * GET ?id=<form>&side=si|bl serves one PDF; POST (multipart: id, si, bl) keeps a new pair.
 * Admins only, as only they change templates: the files are real customer documents.
 */
class BlFormSampleRoute {
  private failure(label: string, error: unknown, fallback: string) {
    const status = error instanceof BlFormNotFoundError ? 404 : error instanceof UserFacingError ? 400 : 500;
    return errorResponse(label, error, fallback, status);
  }

  /** The signed-in admin's id, or the response that refuses everyone else. */
  private async adminId(request: Request): Promise<{ userId: string } | { refused: Response }> {
    const { userId, isAdmin } = await adminAuthService.getAccess(request);
    if (!userId) return { refused: Response.json({ message: "กรุณาเข้าสู่ระบบ" }, { status: 401 }) };
    if (!isAdmin) return { refused: Response.json({ message: "เฉพาะผู้ดูแลระบบเท่านั้นที่เปิดไฟล์ตัวอย่างของแม่แบบได้" }, { status: 403 }) };
    return { userId };
  }

  async get(request: Request) {
    try {
      const access = await this.adminId(request);
      if ("refused" in access) return access.refused;
      const params = new URL(request.url).searchParams;
      const { bytes, fileName } = await blFormService.readSample(params.get("id"), params.get("side"));
      return new Response(new Uint8Array(bytes), { headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(fileName)}`,
        "Cache-Control": "no-store",
      } });
    } catch (error) {
      return this.failure("GET /api/bl-forms/sample", error, "โหลดไฟล์ตัวอย่างของแม่แบบไม่สำเร็จ");
    }
  }

  async post(request: Request) {
    try {
      const access = await this.adminId(request);
      if ("refused" in access) return access.refused;
      const form = await request.formData();
      const files = await blFormService.saveSample(form.get("id"), form, access.userId);
      return Response.json({ data: files, message: "เก็บไฟล์ตัวอย่างไว้กับแม่แบบแล้ว" });
    } catch (error) {
      return this.failure("POST /api/bl-forms/sample", error, "เก็บไฟล์ตัวอย่างไม่สำเร็จ");
    }
  }
}

const blFormSampleRoute = new BlFormSampleRoute();

export async function GET(request: Request) {
  return blFormSampleRoute.get(request);
}

export async function POST(request: Request) {
  return blFormSampleRoute.post(request);
}
