import { UserFacingError } from "@/core/errors/userFacingError";
import { BlFormNotFoundError, blFormService } from "@/core/services/server/blForm.service";
import { adminAuthService } from "@/lib/server/adminAuth";
import { errorResponse } from "@/lib/server/apiError";

export const runtime = "nodejs";

/** Taught BL forms, shared by everyone who compares: anyone signed in reads, saves and removes; each change is logged. */
class BlFormsRoute {
  private failure(label: string, error: unknown, fallback: string) {
    const status = error instanceof BlFormNotFoundError ? 404 : error instanceof UserFacingError ? 400 : 500;
    return errorResponse(label, error, fallback, status);
  }

  private async userId(request: Request) {
    return (await adminAuthService.getAccess(request)).userId;
  }

  private static signIn() {
    return Response.json({ message: "กรุณาเข้าสู่ระบบ" }, { status: 401 });
  }

  async get(request: Request) {
    try {
      if (!await this.userId(request)) return BlFormsRoute.signIn();
      return Response.json({ data: await blFormService.list() });
    } catch (error) {
      return this.failure("GET /api/bl-forms", error, "โหลดฟอร์มสายเรือไม่สำเร็จ");
    }
  }

  async post(request: Request) {
    try {
      const userId = await this.userId(request);
      if (!userId) return BlFormsRoute.signIn();
      const form = await blFormService.save(await request.json(), userId);
      return Response.json({ data: form, message: `บันทึกฟอร์มสายเรือ ${form.carrier} แล้ว` });
    } catch (error) {
      return this.failure("POST /api/bl-forms", error, "บันทึกฟอร์มไม่สำเร็จ");
    }
  }

  async delete(request: Request) {
    try {
      const userId = await this.userId(request);
      if (!userId) return BlFormsRoute.signIn();
      const form = await blFormService.remove(await request.json(), userId);
      return Response.json({ data: form, message: `ลบฟอร์มสายเรือ ${form.carrier} แล้ว` });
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
