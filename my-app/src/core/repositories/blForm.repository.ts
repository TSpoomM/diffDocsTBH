import type { ResultSetHeader, RowDataPacket } from "mysql2";
import type { BlFormInput, BlFormModel } from "@/core/models/compare/blForm.model";
import { pool } from "@/lib/server/db";
import { actionLogRepository } from "./actionLog.repository";

type FormRow = RowDataPacket & {
  id: number; carrier: string; keywords: string; page: number; boxes: string; updated_by: string; updated_at: Date | string | null;
};

/** Same as scripts/migrations/009_bl_form.sql. */
const CREATE_TABLE = `CREATE TABLE IF NOT EXISTS tb_bl_form (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  carrier VARCHAR(80) NOT NULL,
  keywords TEXT NOT NULL,
  page TINYINT UNSIGNED NOT NULL DEFAULT 1,
  boxes TEXT NOT NULL,
  created_by VARCHAR(50) NOT NULL,
  updated_by VARCHAR(50) NOT NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`;

const COLUMNS = "id, carrier, keywords, page, boxes, updated_by, updated_at";

export class BlFormRepository {
  private ready: Promise<void> | null = null;

  /** Creates the table on first use (see SpellingWordRepository.ensureTable). */
  private ensureTable(): Promise<void> {
    this.ready ??= pool.query(CREATE_TABLE).then(() => undefined, error => {
      this.ready = null;
      throw error;
    });
    return this.ready;
  }

  private static toForm(row: FormRow): BlFormModel {
    const at = row.updated_at instanceof Date ? row.updated_at.toISOString() : row.updated_at;
    return { id: row.id, carrier: row.carrier, keywords: JSON.parse(row.keywords) as string[], page: row.page,
      boxes: JSON.parse(row.boxes) as BlFormModel["boxes"], createdBy: row.updated_by, updatedAt: at ?? "" };
  }

  private async findById(id: number): Promise<BlFormModel | null> {
    const [rows] = await pool.query<FormRow[]>(`SELECT ${COLUMNS} FROM tb_bl_form WHERE id = ?`, [id]);
    return rows[0] ? BlFormRepository.toForm(rows[0]) : null;
  }

  async findAll(): Promise<BlFormModel[]> {
    await this.ensureTable();
    const [rows] = await pool.query<FormRow[]>(`SELECT ${COLUMNS} FROM tb_bl_form ORDER BY carrier, id`);
    return rows.map(BlFormRepository.toForm);
  }

  async create(form: BlFormInput, actorId: string): Promise<BlFormModel> {
    await this.ensureTable();
    const [result] = await pool.execute<ResultSetHeader>(
      "INSERT INTO tb_bl_form (carrier, keywords, page, boxes, created_by, updated_by) VALUES (?, ?, ?, ?, ?, ?)",
      [form.carrier, JSON.stringify(form.keywords), form.page, JSON.stringify(form.boxes), actorId, actorId]);
    await actionLogRepository.create(actorId, `สอนฟอร์ม BL สายเรือ ${form.carrier}`);
    return (await this.findById(result.insertId))!;
  }

  /** The updated form, or null when it was deleted meanwhile. */
  async update(id: number, form: BlFormInput, actorId: string): Promise<BlFormModel | null> {
    await this.ensureTable();
    const [result] = await pool.execute<ResultSetHeader>(
      "UPDATE tb_bl_form SET carrier = ?, keywords = ?, page = ?, boxes = ?, updated_by = ? WHERE id = ?",
      [form.carrier, JSON.stringify(form.keywords), form.page, JSON.stringify(form.boxes), actorId, id]);
    if (!result.affectedRows) return null;
    await actionLogRepository.create(actorId, `แก้ฟอร์ม BL สายเรือ ${form.carrier}`);
    return this.findById(id);
  }

  /** The removed form, or null when it was already gone. */
  async deleteById(id: number, actorId: string): Promise<BlFormModel | null> {
    await this.ensureTable();
    const form = await this.findById(id);
    if (!form) return null;
    await pool.execute("DELETE FROM tb_bl_form WHERE id = ?", [id]);
    await actionLogRepository.create(actorId, `ลบฟอร์ม BL สายเรือ ${form.carrier}`);
    return form;
  }
}

export const blFormRepository = new BlFormRepository();
