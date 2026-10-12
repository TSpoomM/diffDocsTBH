import type { ResultSetHeader, RowDataPacket } from "mysql2";
import { pool } from "@/lib/server/db";

type UserRow = RowDataPacket & {
  userInv: string;
  passwordInv: string;
  fs_id: string | number | null;
};

export class UserRepository {
  async findByUserInv(userInv: string): Promise<UserRow | null> {
    const [rows] = await pool.query<UserRow[]>(
      "SELECT userInv, passwordInv, fs_id FROM db_tbh_user WHERE userInv = ? LIMIT 1",
      [userInv],
    );
    return rows[0] ?? null;
  }

  async replacePasswordHashIfCurrent(userInv: string, oldHash: string, newHash: string): Promise<boolean> {
    const [result] = await pool.execute<ResultSetHeader>(
      "UPDATE db_tbh_user SET passwordInv = ? WHERE userInv = ? AND passwordInv = ?",
      [newHash, userInv, oldHash],
    );
    return result.affectedRows === 1;
  }
}

export const userRepository = new UserRepository();
