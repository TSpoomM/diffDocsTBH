import type { AdminRole, RoleChange } from "@/core/models/admin";

/** An action-log row as the role history reads it. */
export type RoleLogRow = {
  Logid: number;
  empId: string | number;
  createdDate: Date | string;
  action: string;
  emp_name?: string | null;
};

const SET = "เพิ่ม/แก้ไข admin: ";
const REMOVE = "ลบ admin: ";
const LINE = /^(\S+) \((\w+)\)(?: เดิม: (\w+))?$/;

/**
 * The words the action log uses for role changes, written by AdminRepository and read back here for the
 * role page's history. Older lines lack " เดิม: …" (the role before), so `previous` is then unknown.
 */
export class RoleLog {
  /** The LIKE patterns that pick role changes out of the action log. */
  static readonly patterns = [`${SET}%`, `${REMOVE}%`];

  private static role(value: string | undefined): AdminRole | null | undefined {
    if (value === "admin" || value === "super_admin") return value;
    if (value === "superAdmin") return "super_admin";
    if (value === "user") return null;
    return undefined;
  }

  static set(fsId: string, role: AdminRole, previous: AdminRole | null) {
    return `${SET}${fsId} (${role}) เดิม: ${previous ?? "user"}`;
  }

  static remove(fsId: string, previous: AdminRole) {
    return `${REMOVE}${fsId} (${previous})`;
  }

  private static date(value: Date | string) {
    if (value instanceof Date) return Number.isNaN(value.getTime()) ? "" : value.toISOString();
    return String(value ?? "");
  }

  /** A logged line as a role change, or null when it is not one. */
  static read(row: RoleLogRow): RoleChange | null {
    const removed = row.action.startsWith(REMOVE);
    if (!removed && !row.action.startsWith(SET)) return null;
    const match = LINE.exec(row.action.slice(removed ? REMOVE.length : SET.length).trim());
    if (!match) return null;
    const named = RoleLog.role(match[2]);
    if (!named) return null;
    const actorId = String(row.empId).trim();
    const previous = removed ? named : RoleLog.role(match[3]);
    return {
      id: Number(row.Logid), date: RoleLog.date(row.createdDate), actorId,
      actorName: row.emp_name?.trim() || actorId, fsId: match[1],
      role: removed ? null : named, ...(previous !== undefined ? { previous } : {}),
    };
  }
}
