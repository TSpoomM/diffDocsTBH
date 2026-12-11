import { describe, expect, it } from "vitest";
import { RoleLog } from "./roleLog";

const row = (action: string) => ({ Logid: 7, empId: " 900 ", createdDate: "2026-01-02 03:04:05", action, emp_name: "Boss" });

describe("RoleLog", () => {
  it("reads a role given, with the role before", () => {
    expect(RoleLog.read(row(RoleLog.set("101", "super_admin", "admin")))).toEqual({
      id: 7, date: "2026-01-02 03:04:05", actorId: "900", actorName: "Boss", fsId: "101", role: "super_admin", previous: "admin",
    });
    expect(RoleLog.read(row(RoleLog.set("102", "admin", null)))).toMatchObject({ fsId: "102", role: "admin", previous: null });
  });

  it("reads a role taken away as going back to user", () => {
    expect(RoleLog.read(row(RoleLog.remove("103", "admin")))).toMatchObject({ fsId: "103", role: null, previous: "admin" });
  });

  it("reads older lines that did not record the role before", () => {
    const change = RoleLog.read(row("เพิ่ม/แก้ไข admin: 104 (admin)"));
    expect(change).toMatchObject({ fsId: "104", role: "admin" });
    expect(change).not.toHaveProperty("previous");
  });

  it("ignores other log lines", () => {
    expect(RoleLog.read(row("บันทึกชุดกฎ: X"))).toBeNull();
    expect(RoleLog.read(row("ลบ admin: 105 (guest)"))).toBeNull();
  });

  it("falls back to the id when the actor has no name", () => {
    expect(RoleLog.read({ ...row(RoleLog.remove("106", "admin")), emp_name: null })?.actorName).toBe("900");
  });
});
