import type { RowDataPacket } from "mysql2";
import type { Pool, PoolConnection } from "mysql2/promise";
import type { CustomerProfileLog, CustomerProfileLogAction } from "@/core/models/compare/customerProfile.model";
import { pool } from "@/lib/server/db";

type LogRow = RowDataPacket & {
  id: number;
  profile_id: number;
  profile_name: string;
  action: string;
  changes: string | null;
  actor_id: string;
  actor_name: string | null;
  created_at: Date | string;
};

export type NewCustomerProfileLog = Pick<CustomerProfileLog, "profileId" | "profileName" | "action" | "changes" | "actorId">;

const ACTIONS: CustomerProfileLogAction[] = ["create", "update", "delete"];

/** Who created, edited or deleted each customer check list. Rows outlive the list they describe. */
export class CustomerProfileLogRepository {
  private static changes(value: string | null): string[] {
    try {
      const parsed: unknown = JSON.parse(value ?? "[]");
      return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : [];
    } catch {
      return [];
    }
  }

  private toLog(row: LogRow): CustomerProfileLog | null {
    const action = ACTIONS.find(candidate => candidate === row.action);
    if (!action) return null;
    return {
      id: Number(row.id),
      profileId: Number(row.profile_id),
      profileName: row.profile_name,
      action,
      changes: CustomerProfileLogRepository.changes(row.changes),
      actorId: String(row.actor_id),
      actorName: row.actor_name?.trim() || null,
      createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
    };
  }

  async create(entry: NewCustomerProfileLog, connection: Pool | PoolConnection = pool) {
    await connection.execute(
      `INSERT INTO tb_customer_check_profile_log (profile_id, profile_name, action, changes, actor_id, created_at)
       VALUES (?, ?, ?, ?, ?, NOW())`,
      [entry.profileId, entry.profileName, entry.action, JSON.stringify(entry.changes), entry.actorId],
    );
  }

  /** Newest first; one customer's entries when `profileId` is given, every customer's (deleted ones too) otherwise. */
  async find(profileId: number | null, limit: number): Promise<CustomerProfileLog[]> {
    const [rows] = await pool.query<LogRow[]>(
      `SELECT l.id, l.profile_id, l.profile_name, l.action, l.changes, l.actor_id, l.created_at,
         (SELECT e.emp_name FROM tb_employee_list e
          -- tb_employee_list is shared with other TBH systems and uses a different collation from this table.
          WHERE TRIM(CAST(e.fs_id AS CHAR)) COLLATE utf8mb4_unicode_ci = TRIM(l.actor_id) COLLATE utf8mb4_unicode_ci LIMIT 1) AS actor_name
       FROM tb_customer_check_profile_log l
       ${profileId === null ? "" : "WHERE l.profile_id = ?"}
       ORDER BY l.created_at DESC, l.id DESC LIMIT ?`,
      profileId === null ? [limit] : [profileId, limit],
    );
    return rows.flatMap(row => this.toLog(row) ?? []);
  }
}

export const customerProfileLogRepository = new CustomerProfileLogRepository();
