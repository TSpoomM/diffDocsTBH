import type { ResultSetHeader, RowDataPacket } from "mysql2";
import type { BlFormInput, BlFormModel, TaughtBlForm } from "@/core/models/compare/blForm.model";
import { pool } from "@/lib/server/db";
import { actionLogRepository } from "./actionLog.repository";

type FormRow = RowDataPacket & {
  id: number; carrier: string; keywords: string; page: number; boxes: string; template: string | null; updated_by: string; updated_at: Date | string | null;
};

/** The parts of a carrier template kept in the `template` column. */
type TemplateColumn = Pick<TaughtBlForm, "siKeywords" | "regions" | "sample">;

/** Same as scripts/migrations/009_bl_form.sql plus 012_bl_form_template.sql. */
const CREATE_TABLE = `CREATE TABLE IF NOT EXISTS tb_bl_form (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  carrier VARCHAR(80) NOT NULL,
  keywords TEXT NOT NULL,
  page TINYINT UNSIGNED NOT NULL DEFAULT 1,
  boxes TEXT NOT NULL,
  template TEXT NULL,
  created_by VARCHAR(50) NOT NULL,
  updated_by VARCHAR(50) NOT NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`;

const COLUMNS = "id, carrier, keywords, page, boxes, template, updated_by, updated_at";

/** The column 012_bl_form_template.sql adds, for a table created before it. */
const ADD_TEMPLATE = "ALTER TABLE tb_bl_form ADD COLUMN template TEXT NULL AFTER boxes";

export class BlFormRepository {
  private ready: Promise<void> | null = null;

  /** Creates the table on first use (see SpellingWordRepository.ensureTable), and adds the template column to an older one. */
  private ensureTable(): Promise<void> {
    this.ready ??= (async () => {
      await pool.query(CREATE_TABLE);
      const [rows] = await pool.query<RowDataPacket[]>(
        "SELECT COUNT(*) AS found FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'tb_bl_form' AND column_name = 'template'");
      if (!Number(rows[0]?.found)) await pool.query(ADD_TEMPLATE);
    })().catch(error => {
      this.ready = null;
      throw error;
    });
    return this.ready;
  }

  private static templateColumn(form: BlFormInput): string | null {
    const { siKeywords, regions, sample } = form;
    const column: TemplateColumn = { ...siKeywords?.length && { siKeywords }, ...regions?.length && { regions }, ...sample && { sample } };
    return Object.keys(column).length ? JSON.stringify(column) : null;
  }

  private static toForm(row: FormRow): BlFormModel {
    const at = row.updated_at instanceof Date ? row.updated_at.toISOString() : row.updated_at;
    const template = row.template ? JSON.parse(row.template) as TemplateColumn : {};
    return { id: row.id, carrier: row.carrier, keywords: JSON.parse(row.keywords) as string[], page: row.page,
      boxes: JSON.parse(row.boxes) as BlFormModel["boxes"], ...template, createdBy: row.updated_by, updatedAt: at ?? "" };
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
      "INSERT INTO tb_bl_form (carrier, keywords, page, boxes, template, created_by, updated_by) VALUES (?, ?, ?, ?, ?, ?, ?)",
      [form.carrier, JSON.stringify(form.keywords), form.page, JSON.stringify(form.boxes), BlFormRepository.templateColumn(form), actorId, actorId]);
    await actionLogRepository.create(actorId, `สอนแม่แบบสายเรือ ${form.carrier}`);
    return (await this.findById(result.insertId))!;
  }

  /** The updated form, or null when it was deleted meanwhile. */
  async update(id: number, form: BlFormInput, actorId: string): Promise<BlFormModel | null> {
    await this.ensureTable();
    const [result] = await pool.execute<ResultSetHeader>(
      "UPDATE tb_bl_form SET carrier = ?, keywords = ?, page = ?, boxes = ?, template = ?, updated_by = ? WHERE id = ?",
      [form.carrier, JSON.stringify(form.keywords), form.page, JSON.stringify(form.boxes), BlFormRepository.templateColumn(form), actorId, id]);
    if (!result.affectedRows) return null;
    await actionLogRepository.create(actorId, `แก้แม่แบบสายเรือ ${form.carrier}`);
    return this.findById(id);
  }

  /** The removed form, or null when it was already gone. */
  async deleteById(id: number, actorId: string): Promise<BlFormModel | null> {
    await this.ensureTable();
    const form = await this.findById(id);
    if (!form) return null;
    await pool.execute("DELETE FROM tb_bl_form WHERE id = ?", [id]);
    await actionLogRepository.create(actorId, `ลบแม่แบบสายเรือ ${form.carrier}`);
    return form;
  }
}

export const blFormRepository = new BlFormRepository();
