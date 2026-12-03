import { describe, expect, it } from "vitest";
import { describeError } from "./errorMessage";
import { ApiError } from "./http.service";

describe("describeError", () => {
  it("says the server could not be reached", () => {
    expect(describeError(new ApiError("เชื่อมต่อเซิร์ฟเวอร์ไม่ได้", 0), "บันทึกไม่สำเร็จ"))
      .toEqual({ title: "บันทึกไม่สำเร็จ", description: expect.stringContaining("อินเทอร์เน็ต") });
  });

  it("says the session ended, and that a permission is missing", () => {
    expect(describeError(new ApiError("กรุณาเข้าสู่ระบบ", 401), "โหลดไม่สำเร็จ").description).toContain("เข้าสู่ระบบใหม่");
    expect(describeError(new ApiError("เฉพาะ Admin เท่านั้น", 403), "บันทึกไม่สำเร็จ").description)
      .toBe("เฉพาะ Admin เท่านั้น · บัญชีนี้ไม่มีสิทธิ์ทำรายการนี้");
  });

  it("gives the server's own reason for invalid input", () => {
    expect(describeError(new ApiError("มีลูกค้าชื่อ \"YY\" อยู่แล้ว", 400), "บันทึกรายการตรวจไม่สำเร็จ"))
      .toEqual({ title: "บันทึกรายการตรวจไม่สำเร็จ", description: "มีลูกค้าชื่อ \"YY\" อยู่แล้ว" });
  });

  it("gives the cause of a server failure when the server knows it", () => {
    const error = new ApiError("บันทึกรายการตรวจไม่สำเร็จ", 500, { detail: "ฐานข้อมูลยังไม่อัปเดตตามเวอร์ชันของระบบ" });
    expect(describeError(error, "x")).toEqual({ title: "บันทึกรายการตรวจไม่สำเร็จ", description: "ฐานข้อมูลยังไม่อัปเดตตามเวอร์ชันของระบบ" });
    expect(describeError(new ApiError("โหลดไม่สำเร็จ", 502), "x").description).toContain("HTTP 502");
  });

  it("explains PDF failures in Thai", () => {
    const pdf = Object.assign(new Error("Invalid PDF structure."), { name: "InvalidPDFException" });
    expect(describeError(pdf, "เปรียบเทียบไม่สำเร็จ").description).toContain("ไม่ใช่ PDF หรือไฟล์เสีย");
    const locked = Object.assign(new Error("No password given"), { name: "PasswordException" });
    expect(describeError(locked, "เปรียบเทียบไม่สำเร็จ").description).toContain("รหัสผ่าน");
  });

  it("falls back to the error's own message", () => {
    expect(describeError(new Error("ไม่พบหน้า 3"), "เปรียบเทียบไม่สำเร็จ")).toEqual({ title: "เปรียบเทียบไม่สำเร็จ", description: "ไม่พบหน้า 3" });
  });
});
