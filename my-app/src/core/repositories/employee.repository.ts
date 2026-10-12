import type { RowDataPacket } from "mysql2";
import { pool } from "@/lib/server/db";

export type EmployeeOption = { fsId: string; name: string };
type EmployeeRow = RowDataPacket & { fs_id: string | number | null; emp_name: string | null };

export class EmployeeRepository {
  async findOptions(): Promise<EmployeeOption[]> {
    const [rows] = await pool.query<EmployeeRow[]>(
      `SELECT fs_id, emp_name FROM tb_employee_list
       WHERE fs_id IS NOT NULL AND TRIM(CAST(fs_id AS CHAR)) <> ''
         AND emp_name IS NOT NULL AND TRIM(emp_name) <> ''
       ORDER BY emp_name ASC LIMIT 1000`,
    );
    return rows.flatMap((row) => {
      const fsId = String(row.fs_id ?? "").trim();
      const name = row.emp_name?.trim() || "";
      return fsId && name ? [{ fsId, name }] : [];
    });
  }
}

export const employeeRepository = new EmployeeRepository();
