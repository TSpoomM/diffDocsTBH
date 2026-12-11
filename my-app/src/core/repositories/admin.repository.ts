import type { ResultSetHeader, RowDataPacket } from "mysql2";
import type { PoolConnection } from "mysql2/promise";
import { pool } from "@/lib/server/db";
import type { AdminRole } from "@/core/models/database";
import type { AdminUser, RoleChange } from "@/core/models/admin";
import { actionLogRepository } from "./actionLog.repository";
import { LastSuperAdminError } from "@/core/errors/lastSuperAdminError";
import { SuperAdminRequiredError } from "@/core/errors/superAdminRequiredError";
import { SelfRoleChangeError } from "@/core/errors/selfRoleChangeError";
import { RoleLog, type RoleLogRow } from "@/core/services/server/roleLog";

type AdminRow = RowDataPacket & {
  idUser: number;
  fs_id: string | number;
  emp_name: string | null;
  role: string;
  createdDate: Date | string | null;
};

const SELECT_ADMINS = `
  SELECT a.idUser, a.fs_id, a.role, a.createdDate, e.emp_name
  FROM tb_admin a
  LEFT JOIN tb_employee_list e ON TRIM(CAST(e.fs_id AS CHAR)) = TRIM(CAST(a.fs_id AS CHAR))
`;

export class AdminRepository {
  private async transaction<T>(work: (connection: PoolConnection) => Promise<T>): Promise<T> {
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      const result = await work(connection);
      await connection.commit();
      return result;
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }

  private async lockSuperAdmins(connection: PoolConnection, actorId: string) {
    const [rows] = await connection.query<(RowDataPacket & { idUser: number; fs_id: string | number })[]>(
      "SELECT idUser, fs_id FROM tb_admin WHERE role IN ('super_admin', 'superAdmin') FOR UPDATE",
    );
    if (!rows.some((row) => String(row.fs_id).trim() === actorId.trim())) {
      throw new SuperAdminRequiredError();
    }
    return rows.map((row) => Number(row.idUser));
  }

  private toAdminUser(row: AdminRow): AdminUser | null {
    const role = row.role === "superAdmin" ? "super_admin" : row.role;
    if (role !== "admin" && role !== "super_admin") return null;
    const fsId = String(row.fs_id).trim();
    if (!fsId) return null;
    return {
      idUser: Number(row.idUser),
      fsId,
      name: row.emp_name?.trim() || fsId,
      role,
      createdDate: row.createdDate instanceof Date
        ? row.createdDate.toISOString().slice(0, 10)
        : row.createdDate ? String(row.createdDate) : null,
    };
  }

  async findByFsId(fsId: string): Promise<AdminUser | null> {
    const [rows] = await pool.query<AdminRow[]>(
      `${SELECT_ADMINS} WHERE TRIM(CAST(a.fs_id AS CHAR)) = ? ORDER BY a.role = 'super_admin' DESC, a.idUser DESC LIMIT 1`,
      [fsId.trim()],
    );
    return rows[0] ? this.toAdminUser(rows[0]) : null;
  }

  async findAll(): Promise<AdminUser[]> {
    const [rows] = await pool.query<AdminRow[]>(
      `${SELECT_ADMINS} ORDER BY a.role = 'super_admin' DESC, e.emp_name ASC, a.fs_id ASC`,
    );
    return rows.flatMap((row) => {
      const admin = this.toAdminUser(row);
      return admin ? [admin] : [];
    });
  }

  /** The latest role changes, newest first, each with the name of who made it. */
  async roleHistory(limit: number): Promise<RoleChange[]> {
    const [rows] = await pool.query<(RowDataPacket & RoleLogRow)[]>(
      `SELECT l.Logid, l.empId, l.createdDate, l.action,
        (SELECT e.emp_name FROM tb_employee_list e WHERE TRIM(CAST(e.fs_id AS CHAR)) = TRIM(CAST(l.empId AS CHAR)) LIMIT 1) AS emp_name
      FROM tb_action_log l WHERE l.action LIKE ? OR l.action LIKE ?
      ORDER BY l.createdDate DESC, l.Logid DESC LIMIT ?`,
      [...RoleLog.patterns, limit],
    );
    return rows.flatMap((row) => {
      const change = RoleLog.read(row);
      return change ? [change] : [];
    });
  }

  async upsert(input: { fsId: string; role: AdminRole }, actorId: string): Promise<AdminUser> {
    return this.transaction(async (connection) => {
      const superIds = await this.lockSuperAdmins(connection, actorId);
      const [rows] = await connection.query<AdminRow[]>(
        `${SELECT_ADMINS} WHERE TRIM(CAST(a.fs_id AS CHAR)) = ? ORDER BY a.role IN ('super_admin', 'superAdmin') DESC, a.idUser DESC LIMIT 1 FOR UPDATE`,
        [input.fsId],
      );
      const existing = rows[0] ? this.toAdminUser(rows[0]) : null;
      if (existing?.role === "super_admin" && input.role !== "super_admin" && superIds.length <= 1) {
        throw new LastSuperAdminError();
      }
      if (existing && existing.fsId === actorId.trim() && existing.role !== input.role) throw new SelfRoleChangeError();

      let admin: AdminUser;
      if (existing) {
        await connection.execute("UPDATE tb_admin SET role = ? WHERE idUser = ?", [input.role, existing.idUser]);
        admin = { ...existing, role: input.role };
      } else {
        const [result] = await connection.execute<ResultSetHeader>(
          "INSERT INTO tb_admin (fs_id, role, createdDate) VALUES (?, ?, CURDATE())",
          [input.fsId, input.role],
        );
        admin = {
          idUser: result.insertId,
          fsId: input.fsId,
          name: input.fsId,
          role: input.role,
          createdDate: new Date().toISOString().slice(0, 10),
        };
      }
      await actionLogRepository.create(actorId, RoleLog.set(admin.fsId, admin.role, existing?.role ?? null), connection);
      return admin;
    });
  }

  async deleteById(idUser: number, actorId: string): Promise<AdminUser | null> {
    return this.transaction(async (connection) => {
      const superIds = await this.lockSuperAdmins(connection, actorId);
      const [rows] = await connection.query<AdminRow[]>(
        `${SELECT_ADMINS} WHERE a.idUser = ? LIMIT 1 FOR UPDATE`, [idUser],
      );
      const admin = rows[0] ? this.toAdminUser(rows[0]) : null;
      if (!admin) return null;
      if (admin.role === "super_admin" && superIds.length <= 1) throw new LastSuperAdminError();
      if (admin.fsId === actorId.trim()) throw new SelfRoleChangeError();
      await connection.execute("DELETE FROM tb_admin WHERE idUser = ?", [idUser]);
      await actionLogRepository.create(actorId, RoleLog.remove(admin.fsId, admin.role), connection);
      return admin;
    });
  }
}

export const adminRepository = new AdminRepository();
