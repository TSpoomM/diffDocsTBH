import { ApiError } from "./http.service";

/** What to tell the user about a failure: what didn't work (`title`) and why, with what to do (`description`). */
export type ErrorMessage = { title: string; description: string };

/**
 * Turns any error into words for a notification. `action` names what was being done ("บันทึกไม่สำเร็จ");
 * the description says why, from the server's own reason when it gave one, else from the kind of failure.
 */
export function describeError(error: unknown, action: string): ErrorMessage {
  if (error instanceof ApiError) {
    const detail = typeof error.body.detail === "string" ? error.body.detail : "";
    if (error.status === 0) {
      return { title: action, description: "เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ · ตรวจอินเทอร์เน็ตหรือ VPN ของบริษัท แล้วลองใหม่" };
    }
    if (error.status === 401) {
      return { title: action, description: "ยังไม่ได้เข้าสู่ระบบ หรือหมดเวลาเข้าสู่ระบบแล้ว · กรุณาเข้าสู่ระบบใหม่" };
    }
    if (error.status === 403) {
      return { title: action, description: `${error.message} · บัญชีนี้ไม่มีสิทธิ์ทำรายการนี้` };
    }
    if (error.status === 429) {
      return { title: action, description: error.message || "ทำรายการถี่เกินไป · รอสักครู่แล้วลองใหม่" };
    }
    if (error.status >= 500) {
      // The server's message already says what failed; the detail (when known) says why.
      return { title: error.message || action, description: detail ||
        `เกิดข้อผิดพลาดที่เซิร์ฟเวอร์ (HTTP ${error.status}) · ลองใหม่อีกครั้ง ถ้ายังไม่ได้ให้แจ้งผู้ดูแลระบบ` };
    }
    // 400 / 404 / 409: the server's message is the reason ("มีลูกค้าชื่อ … อยู่แล้ว").
    return { title: action, description: detail ? `${error.message} · ${detail}` : error.message };
  }
  // pdf.js names its failures; its messages are English internals ("Invalid PDF structure").
  const name = (error as { name?: unknown } | null)?.name;
  if (name === "InvalidPDFException") return { title: action, description: "ไฟล์นี้ไม่ใช่ PDF หรือไฟล์เสีย · ลองเปิดไฟล์ในเครื่องดูก่อน แล้วอัปโหลดใหม่" };
  if (name === "PasswordException") return { title: action, description: "PDF นี้ตั้งรหัสผ่านไว้ ระบบเปิดอ่านไม่ได้ · ขอไฟล์ที่ไม่มีรหัสผ่าน" };
  if (name === "MissingPDFException") return { title: action, description: "หาไฟล์ PDF ไม่เจอ หรือไฟล์ว่างเปล่า · เลือกไฟล์ใหม่" };
  if (name === "AbortError") return { title: action, description: "ยกเลิกการทำงานแล้ว" };
  if (error instanceof Error && error.message) return { title: action, description: error.message };
  return { title: action, description: typeof error === "string" && error ? error : "ไม่ทราบสาเหตุ · ลองใหม่อีกครั้ง" };
}
