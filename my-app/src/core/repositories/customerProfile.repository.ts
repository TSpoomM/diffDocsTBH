import type { ResultSetHeader, RowDataPacket } from "mysql2";
import type { ChecklistItem, CheckMethod, CustomerProfile, CustomerProfileInput, ForbiddenPhrase, HeadingRule } from "@/core/models/compare/customerProfile.model";
import type { Pool, PoolConnection } from "mysql2/promise";
import { CustomerProfileChanges } from "@/core/services/compare/customerProfile.changes";
import { pool } from "@/lib/server/db";
import { actionLogRepository } from "./actionLog.repository";
import { customerProfileLogRepository } from "./customerProfileLog.repository";

type ProfileRow = RowDataPacket & {
  id: number;
  name: string;
  keywords: string | null;
  checks: string | null;
  required_phrases: string | null;
  forbidden_phrases: string | null;
  check_methods: string | null;
  updated_by: string | null;
  updated_at: Date | string | null;
};

const SELECT = "SELECT id, name, keywords, checks, required_phrases, forbidden_phrases, check_methods, updated_by, updated_at FROM tb_customer_check_profile";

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

  private static forbidden(value: string | null): ForbiddenPhrase[] {
    try {
      const parsed: unknown = JSON.parse(value ?? "[]");
      if (!Array.isArray(parsed)) return [];
      return parsed.filter((item): item is ForbiddenPhrase => typeof item?.phrase === "string" &&
        (item.field === null || typeof item.field === "string"));
    } catch {
      return [];
    }
  }

  /**
   * `{ methods: { checkId: method }, headings: [{ title, method }], checklist: [{ title, keywords }] }`;
   * anything unreadable reads as defaults.
   */
  private static checkMethods(value: string | null): { methods: Record<string, CheckMethod>; headingRules: HeadingRule[]; checklist: ChecklistItem[] } {
    try {
      const parsed = JSON.parse(value ?? "{}") as { methods?: unknown; headings?: unknown; checklist?: unknown };
      const methods = parsed.methods && typeof parsed.methods === "object" && !Array.isArray(parsed.methods) ?
        Object.fromEntries(Object.entries(parsed.methods).filter((entry): entry is [string, CheckMethod] => typeof entry[1] === "string")) : {};
      const headingRules = Array.isArray(parsed.headings) ? parsed.headings.filter((rule): rule is HeadingRule =>
        typeof rule?.title === "string" && (rule.method === "present" || rule.method === "manual")) : [];
      const checklist = Array.isArray(parsed.checklist) ? parsed.checklist.filter((item): item is ChecklistItem =>
        typeof item?.title === "string" && Array.isArray(item.keywords) && item.keywords.every((keyword: unknown) => typeof keyword === "string")) : [];
      return { methods, headingRules, checklist };
    } catch {
      return { methods: {}, headingRules: [], checklist: [] };
    }
  }

  private toProfile(row: ProfileRow): CustomerProfile {
    return {
      id: Number(row.id),
      name: row.name,
      keywords: CustomerProfileRepository.list(row.keywords),
      checks: CustomerProfileRepository.list(row.checks),
      requiredPhrases: CustomerProfileRepository.list(row.required_phrases),
      forbiddenPhrases: CustomerProfileRepository.forbidden(row.forbidden_phrases),
      ...CustomerProfileRepository.checkMethods(row.check_methods),
      updatedBy: row.updated_by,
      updatedAt: row.updated_at instanceof Date ? row.updated_at.toISOString() : row.updated_at ? String(row.updated_at) : null,
    };
  }

  /** The change and its history entry are written together, or not at all. */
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

  async findAll(): Promise<CustomerProfile[]> {
    const [rows] = await pool.query<ProfileRow[]>(`${SELECT} ORDER BY name ASC`);
    return rows.map(row => this.toProfile(row));
  }

  async findById(id: number, connection: Pool | PoolConnection = pool, lock = false): Promise<CustomerProfile | null> {
    const [rows] = await connection.query<ProfileRow[]>(`${SELECT} WHERE id = ? LIMIT 1${lock ? " FOR UPDATE" : ""}`, [id]);
    return rows[0] ? this.toProfile(rows[0]) : null;
  }

  /**
   * Creates or updates, and records who did it and what changed. Saving without a change writes nothing.
   * Returns null when updating a profile that no longer exists.
   */
  async save(input: CustomerProfileInput, actorId: string): Promise<CustomerProfile | null> {
    const values = [input.name, JSON.stringify(input.keywords), JSON.stringify(input.checks),
      JSON.stringify(input.requiredPhrases), JSON.stringify(input.forbiddenPhrases),
      JSON.stringify({ methods: input.methods, headings: input.headingRules, checklist: input.checklist }), actorId];
    try {
      return await this.transaction(async connection => {
        let id = input.id;
        let changes: string[];
        if (id) {
          const before = await this.findById(id, connection, true);
          if (!before) return null;
          changes = CustomerProfileChanges.diff(before, input);
          if (!changes.length) return before;
          await connection.execute(
            `UPDATE tb_customer_check_profile SET name = ?, keywords = ?, checks = ?, required_phrases = ?,
             forbidden_phrases = ?, check_methods = ?, updated_by = ?, updated_at = NOW() WHERE id = ?`, [...values, id]);
        } else {
          const [result] = await connection.execute<ResultSetHeader>(
            `INSERT INTO tb_customer_check_profile (name, keywords, checks, required_phrases, forbidden_phrases, check_methods, updated_by, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, NOW())`, values);
          id = result.insertId;
          changes = CustomerProfileChanges.summary(input);
        }
        const action = input.id ? "update" : "create";
        await customerProfileLogRepository.create({ profileId: id, profileName: input.name, action, changes, actorId }, connection);
        await actionLogRepository.create(actorId, `${action === "create" ? "สร้าง" : "แก้ไข"}รายการตรวจของลูกค้า: ${input.name}`, connection);
        return this.findById(id, connection);
      });
    } catch (error) {
      if ((error as { code?: string }).code === "ER_DUP_ENTRY") throw new DuplicateCustomerProfileError();
      throw error;
    }
  }

  async deleteById(id: number, actorId: string): Promise<CustomerProfile | null> {
    return this.transaction(async connection => {
      const profile = await this.findById(id, connection, true);
      if (!profile) return null;
      await connection.execute("DELETE FROM tb_customer_check_profile WHERE id = ?", [id]);
      await customerProfileLogRepository.create({ profileId: id, profileName: profile.name, action: "delete",
        changes: CustomerProfileChanges.summary(profile), actorId }, connection);
      await actionLogRepository.create(actorId, `ลบรายการตรวจของลูกค้า: ${profile.name}`, connection);
      return profile;
    });
  }
}

export const customerProfileRepository = new CustomerProfileRepository();
