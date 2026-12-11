import type { ResultSetHeader, RowDataPacket } from "mysql2";
import type { RuleSetInput, RuleSetModel, RuleSetScope } from "@/core/models/compare/ruleSet.model";
import { pool } from "@/lib/server/db";
import { actionLogRepository } from "./actionLog.repository";

type RuleSetRow = RowDataPacket & {
  id: number; scope: RuleSetScope; name: string; keywords: string; rules_on: string; rules_off: string; phrases: string;
  updated_by: string; updated_at: Date | string | null;
};

/** Same as scripts/migrations/011_rule_set.sql. */
const CREATE_TABLE = `CREATE TABLE IF NOT EXISTS tb_rule_set (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  scope VARCHAR(10) NOT NULL,
  name VARCHAR(80) NOT NULL,
  keywords TEXT NOT NULL,
  rules_on TEXT NOT NULL,
  rules_off TEXT NOT NULL,
  phrases TEXT NOT NULL,
  updated_by VARCHAR(50) NOT NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`;

const COLUMNS = "id, scope, name, keywords, rules_on, rules_off, phrases, updated_by, updated_at";
const WHO = { carrier: "สายเรือ", customer: "ลูกค้า" };

export class RuleSetRepository {
  private ready: Promise<void> | null = null;

  /** Creates the table on first use (see SpellingWordRepository.ensureTable). */
  private ensureTable(): Promise<void> {
    this.ready ??= pool.query(CREATE_TABLE).then(() => undefined, error => {
      this.ready = null;
      throw error;
    });
    return this.ready;
  }

  private static toSet(row: RuleSetRow): RuleSetModel {
    const at = row.updated_at instanceof Date ? row.updated_at.toISOString() : row.updated_at;
    const list = (text: string) => JSON.parse(text) as string[];
    return { id: row.id, scope: row.scope, name: row.name, keywords: list(row.keywords), on: list(row.rules_on), off: list(row.rules_off),
      phrases: list(row.phrases), updatedBy: row.updated_by, updatedAt: at ?? "" };
  }

  private static values(set: RuleSetInput) {
    return [set.scope, set.name, JSON.stringify(set.keywords), JSON.stringify(set.on), JSON.stringify(set.off), JSON.stringify(set.phrases)];
  }

  private async findById(id: number): Promise<RuleSetModel | null> {
    const [rows] = await pool.query<RuleSetRow[]>(`SELECT ${COLUMNS} FROM tb_rule_set WHERE id = ?`, [id]);
    return rows[0] ? RuleSetRepository.toSet(rows[0]) : null;
  }

  async findAll(): Promise<RuleSetModel[]> {
    await this.ensureTable();
    const [rows] = await pool.query<RuleSetRow[]>(`SELECT ${COLUMNS} FROM tb_rule_set ORDER BY scope, name, id`);
    return rows.map(RuleSetRepository.toSet);
  }

  async create(set: RuleSetInput, actorId: string): Promise<RuleSetModel> {
    await this.ensureTable();
    const [result] = await pool.execute<ResultSetHeader>(
      "INSERT INTO tb_rule_set (scope, name, keywords, rules_on, rules_off, phrases, updated_by) VALUES (?, ?, ?, ?, ?, ?, ?)",
      [...RuleSetRepository.values(set), actorId]);
    await actionLogRepository.create(actorId, `ตั้งกฎประจำของ${WHO[set.scope]} ${set.name}`);
    return (await this.findById(result.insertId))!;
  }

  /** The updated set, or null when it was deleted meanwhile. */
  async update(id: number, set: RuleSetInput, actorId: string): Promise<RuleSetModel | null> {
    await this.ensureTable();
    const [result] = await pool.execute<ResultSetHeader>(
      "UPDATE tb_rule_set SET scope = ?, name = ?, keywords = ?, rules_on = ?, rules_off = ?, phrases = ?, updated_by = ? WHERE id = ?",
      [...RuleSetRepository.values(set), actorId, id]);
    if (!result.affectedRows) return null;
    await actionLogRepository.create(actorId, `แก้กฎประจำของ${WHO[set.scope]} ${set.name}`);
    return this.findById(id);
  }

  /** The removed set, or null when it was already gone. */
  async deleteById(id: number, actorId: string): Promise<RuleSetModel | null> {
    await this.ensureTable();
    const set = await this.findById(id);
    if (!set) return null;
    await pool.execute("DELETE FROM tb_rule_set WHERE id = ?", [id]);
    await actionLogRepository.create(actorId, `ลบกฎประจำของ${WHO[set.scope]} ${set.name}`);
    return set;
  }
}

export const ruleSetRepository = new RuleSetRepository();
