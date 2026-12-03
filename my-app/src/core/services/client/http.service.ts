import { basePathService } from "./basePath.service";

type ApiEnvelope<T> = { data?: T; message?: string };

/** A failed API call. `body` keeps the route's full answer, so callers can read fields such as `code`. */
export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly body: Record<string, unknown> = {}) {
    super(message);
    this.name = "ApiError";
  }
}

/**
 * Single client-side entry point for calling the app's API routes.
 * Applies the deploy basePath and unwraps the { data, message } envelope,
 * so no component or controller has to call fetch() itself.
 */
export class HttpService {
  async json<T>(path: string, init?: RequestInit): Promise<T> {
    let response: Response;
    try {
      response = await fetch(basePathService.withBasePath(path), init);
    } catch (cause) {
      // Status 0: the request never got an answer (offline, VPN down, server stopped).
      if ((cause as { name?: string } | null)?.name === "AbortError") throw cause;
      throw new ApiError("เชื่อมต่อเซิร์ฟเวอร์ไม่ได้", 0);
    }
    let body: T & { message?: string };
    try {
      body = (await response.json()) as T & { message?: string };
    } catch {
      // A proxy error page or a server still starting answers with HTML, not the API's JSON.
      throw new ApiError(response.ok ? "เซิร์ฟเวอร์ตอบกลับผิดรูปแบบ" : `เซิร์ฟเวอร์ตอบกลับผิดพลาด (HTTP ${response.status})`, response.status,
        { detail: "เซิร์ฟเวอร์อาจกำลังรีสตาร์ทหรือมีปัญหา · รอสักครู่แล้วลองใหม่ ถ้ายังไม่ได้ให้แจ้งผู้ดูแลระบบ" });
    }
    if (!response.ok) throw new ApiError(body?.message || `คำขอไม่สำเร็จ (HTTP ${response.status})`, response.status, { ...body });
    return body;
  }

  /** Unwraps `data` and fails when the route answered without a payload. */
  async data<T>(path: string, init?: RequestInit): Promise<T> {
    const body = await this.json<ApiEnvelope<T>>(path, init);
    if (body.data === undefined) throw new Error(body.message || "Request failed");
    return body.data;
  }

  /** Unwraps `data`, tolerating routes that legitimately answer with nothing. */
  async optionalData<T>(path: string, init?: RequestInit): Promise<T | undefined> {
    const body = await this.json<ApiEnvelope<T>>(path, init);
    return body.data;
  }

  postJson<T>(path: string, payload: unknown): Promise<T> {
    return this.send("POST", path, payload);
  }

  putJson<T>(path: string, payload: unknown): Promise<T> {
    return this.send("PUT", path, payload);
  }

  /** DELETE routes answer with a message only, so this skips the `data` unwrap. */
  async deleteJson(path: string, payload: unknown) {
    await this.json(path, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  }

  private send<T>(method: "POST" | "PUT", path: string, payload: unknown) {
    return this.data<T>(path, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  }
}

export const httpService = new HttpService();
