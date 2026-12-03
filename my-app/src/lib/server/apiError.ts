import { UserFacingError } from "@/core/errors/userFacingError";

/** The message a route may show the client: the error's own text if it is user-facing, otherwise `fallback`. */
export function clientMessage(error: unknown, fallback: string) {
  return error instanceof UserFacingError ? error.message : fallback;
}

/** Logs an error unless it is an expected, user-facing one (those are normal outcomes such as "not found"). */
export function logUnexpected(label: string, error: unknown) {
  if (!(error instanceof UserFacingError)) console.error(label, error);
}

/**
 * Why an unexpected error happened, in words the user can act on or pass to whoever runs the system.
 * Only the kind of failure is told, never its internals (no SQL, hosts or credentials); the full error
 * stays in the server log. Unknown failures give undefined.
 */
export function failureReason(error: unknown): string | undefined {
  const code = (error as { code?: unknown } | null)?.code;
  switch (code) {
    case "ER_BAD_FIELD_ERROR":
    case "ER_NO_SUCH_TABLE":
      return "ฐานข้อมูลยังไม่อัปเดตตามเวอร์ชันของระบบ (ยังไม่ได้รัน migration) · แจ้งผู้ดูแลระบบ";
    case "ECONNREFUSED":
    case "ETIMEDOUT":
    case "ENOTFOUND":
    case "EHOSTUNREACH":
    case "PROTOCOL_CONNECTION_LOST":
    case "ER_CON_COUNT_ERROR":
      return "เซิร์ฟเวอร์เชื่อมต่อฐานข้อมูลไม่ได้ (ฐานข้อมูลปิดอยู่หรือเครือข่ายมีปัญหา) · ลองใหม่อีกครั้ง ถ้ายังไม่ได้ให้แจ้งผู้ดูแลระบบ";
    case "ER_ACCESS_DENIED_ERROR":
    case "ER_DBACCESS_DENIED_ERROR":
      return "เซิร์ฟเวอร์เข้าฐานข้อมูลไม่ได้ (บัญชีหรือสิทธิ์ของฐานข้อมูลไม่ถูกต้อง) · แจ้งผู้ดูแลระบบ";
    case "ER_DATA_TOO_LONG":
      return "ข้อมูลบางช่องยาวเกินกว่าที่ฐานข้อมูลเก็บได้";
    case "ER_DUP_ENTRY":
      return "ข้อมูลซ้ำกับที่มีอยู่แล้ว";
  }
  if (error instanceof SyntaxError) return "ข้อมูลที่ส่งมาไม่ใช่รูปแบบที่ระบบอ่านได้ (JSON ไม่ถูกต้อง)";
  return undefined;
}

/**
 * The answer to a failed request: `message` says what failed, `detail` (when known) why. Unexpected
 * errors are logged. `status` defaults to 400 for user-facing errors and 500 for everything else.
 */
export function errorResponse(label: string, error: unknown, fallback: string, status?: number) {
  logUnexpected(label, error);
  const detail = error instanceof UserFacingError ? undefined : failureReason(error);
  return Response.json({ message: clientMessage(error, fallback), ...(detail ? { detail } : {}) },
    { status: status ?? (error instanceof UserFacingError ? 400 : 500) });
}
