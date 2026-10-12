import type { ResultSetHeader, RowDataPacket } from "mysql2";
import type { Pool, PoolConnection } from "mysql2/promise";
import { pool } from "@/lib/server/db";

type ActionLogRow = RowDataPacket & {
  Logid: number;
  empId: string;
  createdDate: Date | string;
  action: string;
};

export class ActionLogRepository {
  async create(empId: string, action: string, connection: Pool | PoolConnection = pool) {
    const [result] = await connection.execute<ResultSetHeader>(
      "INSERT INTO tb_action_log (empId, createdDate, action) VALUES (?, NOW(), ?)",
      [empId, action],
    );
    return result.insertId;
  }

  async findRecent(limit: number) {
    const [rows] = await pool.query<ActionLogRow[]>(
      "SELECT Logid, empId, createdDate, action FROM tb_action_log ORDER BY createdDate DESC LIMIT ?",
      [limit],
    );
    return rows;
  }
}

export const actionLogRepository = new ActionLogRepository();
