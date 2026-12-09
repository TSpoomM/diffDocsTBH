import { UserFacingError } from "@/core/errors/userFacingError";
import { SpellingWordNotFoundError, spellingWordService } from "@/core/services/server/spellingWord.service";
import { adminAuthService } from "@/lib/server/adminAuth";
import { errorResponse } from "@/lib/server/apiError";

export const runtime = "nodejs";

/** The spelling check's shared word list: anyone signed in reads, adds and removes; each change is logged. */
class SpellingWordsRoute {
  private failure(label: string, error: unknown, fallback: string) {
    const status = error instanceof SpellingWordNotFoundError ? 404 : error instanceof UserFacingError ? 400 : 500;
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
      if (!await this.userId(request)) return SpellingWordsRoute.signIn();
      return Response.json({ data: await spellingWordService.list() });
    } catch (error) {
      return this.failure("GET /api/spelling-words", error, "โหลดคำศัพท์ไม่สำเร็จ");
    }
  }

  async post(request: Request) {
    try {
      const userId = await this.userId(request);
      if (!userId) return SpellingWordsRoute.signIn();
      const word = await spellingWordService.add(await request.json(), userId);
      return Response.json({ data: word, message: `เพิ่มคำ ${word.word} แล้ว` });
    } catch (error) {
      return this.failure("POST /api/spelling-words", error, "เพิ่มคำไม่สำเร็จ");
    }
  }

  async delete(request: Request) {
    try {
      const userId = await this.userId(request);
      if (!userId) return SpellingWordsRoute.signIn();
      const word = await spellingWordService.remove(await request.json(), userId);
      return Response.json({ data: word, message: `ลบคำ ${word.word} แล้ว` });
    } catch (error) {
      return this.failure("DELETE /api/spelling-words", error, "ลบคำไม่สำเร็จ");
    }
  }
}

const spellingWordsRoute = new SpellingWordsRoute();

export async function GET(request: Request) {
  return spellingWordsRoute.get(request);
}

export async function POST(request: Request) {
  return spellingWordsRoute.post(request);
}

export async function DELETE(request: Request) {
  return spellingWordsRoute.delete(request);
}
