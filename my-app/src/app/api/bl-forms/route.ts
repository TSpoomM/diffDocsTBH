import { UserFacingError } from "@/core/errors/userFacingError";
import { BlFormNotFoundError, blFormService } from "@/core/services/server/blForm.service";
import { adminAuthService } from "@/lib/server/adminAuth";
import { errorResponse } from "@/lib/server/apiError";

export const runtime = "nodejs";

/**
 * Carrier templates, shared by everyone who compares: anyone signed in reads them (every comparison uses
 * them); only admins save or remove them, since a wrong box would misread every later BL of the carrier.
 * Each change is logged.
 */
class BlFormsRoute {
  private failure(label: string, error: unknown, fallback: string) {
    const status = error instanceof BlFormNotFoundError ? 404 : error instanceof UserFacingError ? 400 : 500;
    return errorResponse(label, error, fallback, status);
  }

  private async userId(request: Request) {
    return (await adminAuthService.getAccess(request)).userId;
  }

  /** The signed-in admin's id, or the response that refuses everyone else. */
  private async adminId(request: Request): Promise<{ userId: string } | { refused: Response }> {
    const { userId, isAdmin } = await adminAuthService.getAccess(request);
    if (!userId) return { refused: BlFormsRoute.signIn() };
    if (!isAdmin) return { refused: Response.json({ message: "เฉพาะผู้ดูแลระบบเท่านั้นที่สอนหรือแก้แม่แบบสายเรือได้" }, { status: 403 }) };
    return { userId };
  }

  private static signIn() {
    return Response.json({ message: "กรุณาเข้าสู่ระบบ" }, { status: 401 });
  }

  async get(request: Request) {
    try {
      if (!await this.userId(request)) return BlFormsRoute.signIn();
      return Response.json({ data: await blFormService.list() });
    } catch (error) {
      return this.failure("GET /api/bl-forms", error, "โหลดแม่แบบสายเรือไม่สำเร็จ");
    }
  }

  async post(request: Request) {
    try {
      const access = await this.adminId(request);
      if ("refused" in access) return access.refused;
      const form = await blFormService.save(await request.json(), access.userId);
      return Response.json({ data: form, message: `บันทึกแม่แบบสายเรือ ${form.carrier} แล้ว` });
    } catch (error) {
      return this.failure("POST /api/bl-forms", error, "บันทึกฟอร์มไม่สำเร็จ");
    }
  }

  async delete(request: Request) {
    try {
      const access = await this.adminId(request);
      if ("refused" in access) return access.refused;
      const form = await blFormService.remove(await request.json(), access.userId);
      return Response.json({ data: form, message: `ลบแม่แบบสายเรือ ${form.carrier} แล้ว` });
    } catch (error) {
      return this.failure("DELETE /api/bl-forms", error, "ลบฟอร์มไม่สำเร็จ");
    }
  }
}

const blFormsRoute = new BlFormsRoute();

export async function GET(request: Request) {
  return blFormsRoute.get(request);
}

export async function POST(request: Request) {
  return blFormsRoute.post(request);
}

export async function DELETE(request: Request) {
  return blFormsRoute.delete(request);
}
