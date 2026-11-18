import type { ResultSetHeader, RowDataPacket } from "mysql2";
import type { CustomerProfile, CustomerProfileInput } from "@/core/models/compare/customerProfile.model";
import { pool } from "@/lib/server/db";
import { actionLogRepository } from "./actionLog.repository";

type ProfileRow = RowDataPacket & {
  id: number;
  name: string;
  keywords: string | null;
  checks: string | null;
  required_phrases: string | null;
  updated_by: string | null;
  updated_at: Date | string | null;
};

const SELECT = "SELECT id, name, keywords, checks, required_phrases, updated_by, updated_at FROM tb_customer_check_profile";

export class DuplicateCustomerProfileError extends Error {}

export class CustomerProfileRepository {
  private static list(value: string | null): string[] {
    try {
      const parsed: unknown = JSON.parse(value ?? "[]");
      return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : [];
    } catch {
      return [];
    }
  }

  private toProfile(row: ProfileRow): CustomerProfile {
    return {
      id: Number(row.id),
      name: row.name,
      keywords: CustomerProfileRepository.list(row.keywords),
      checks: CustomerProfileRepository.list(row.checks),
      requiredPhrases: CustomerProfileRepository.list(row.required_phrases),
      updatedBy: row.updated_by,
      updatedAt: row.updated_at instanceof Date ? row.updated_at.toISOString() : row.updated_at ? String(row.updated_at) : null,
    };
  }

  async findAll(): Promise<CustomerProfile[]> {
    const [rows] = await pool.query<ProfileRow[]>(`${SELECT} ORDER BY name ASC`);
    return rows.map(row => this.toProfile(row));
  }

  async findById(id: number): Promise<CustomerProfile | null> {
    const [rows] = await pool.query<ProfileRow[]>(`${SELECT} WHERE id = ? LIMIT 1`, [id]);
    return rows[0] ? this.toProfile(rows[0]) : null;
  }

  /** Creates or updates; returns null when updating a profile that no longer exists. */
  async save(input: CustomerProfileInput, actorId: string): Promise<CustomerProfile | null> {
    const values = [input.name, JSON.stringify(input.keywords), JSON.stringify(input.checks),
      JSON.stringify(input.requiredPhrases), actorId];
    try {
      let id = input.id;
      if (id) {
        const [result] = await pool.execute<ResultSetHeader>(
          `UPDATE tb_customer_check_profile SET name = ?, keywords = ?, checks = ?, required_phrases = ?,
           updated_by = ?, updated_at = NOW() WHERE id = ?`, [...values, id]);
        if (!result.affectedRows) return null;
      } else {
        const [result] = await pool.execute<ResultSetHeader>(
          `INSERT INTO tb_customer_check_profile (name, keywords, checks, required_phrases, updated_by, updated_at)
           VALUES (?, ?, ?, ?, ?, NOW())`, values);
        id = result.insertId;
      }
      await actionLogRepository.create(actorId, `บันทึกรายการตรวจของลูกค้า: ${input.name}`);
      return this.findById(id);
    } catch (error) {
      if ((error as { code?: string }).code === "ER_DUP_ENTRY") throw new DuplicateCustomerProfileError();
      throw error;
    }
  }

  async deleteById(id: number, actorId: string): Promise<CustomerProfile | null> {
    const profile = await this.findById(id);
    if (!profile) return null;
    await pool.execute("DELETE FROM tb_customer_check_profile WHERE id = ?", [id]);
    await actionLogRepository.create(actorId, `ลบรายการตรวจของลูกค้า: ${profile.name}`);
    return profile;
  }
}

export const customerProfileRepository = new CustomerProfileRepository();
