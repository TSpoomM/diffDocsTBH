import type { ResultSetHeader, RowDataPacket } from "mysql2";
import type { BlFormInput, BlFormModel, SampleSide, StoredSampleFiles, TaughtBlForm } from "@/core/models/compare/blForm.model";
import { pool } from "@/lib/server/db";
import { actionLogRepository } from "./actionLog.repository";

type SampleNameRow = RowDataPacket & { form_id: number; side: SampleSide; file_name: string };
type SampleFileRow = RowDataPacket & { file_name: string; pdf: Buffer };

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

/** Same as scripts/migrations/013_bl_form_sample.sql. */
const CREATE_SAMPLE_TABLE = `CREATE TABLE IF NOT EXISTS tb_bl_form_sample (
  form_id INT UNSIGNED NOT NULL,
  side ENUM('si', 'bl') NOT NULL,
  file_name VARCHAR(255) NOT NULL,
  pdf LONGBLOB NOT NULL,
  updated_by VARCHAR(50) NOT NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (form_id, side)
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
      await pool.query(CREATE_SAMPLE_TABLE);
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

  /** Each form's kept sample files by name (not their bytes), for the forms that have both sides. */
  private static async storedNames(ids?: number[]): Promise<Map<number, StoredSampleFiles>> {
    if (ids && !ids.length) return new Map();
    const [rows] = ids
      ? await pool.query<SampleNameRow[]>("SELECT form_id, side, file_name FROM tb_bl_form_sample WHERE form_id IN (?)", [ids])
      : await pool.query<SampleNameRow[]>("SELECT form_id, side, file_name FROM tb_bl_form_sample");
    const partial = new Map<number, Partial<StoredSampleFiles>>();
    for (const row of rows) partial.set(row.form_id, { ...partial.get(row.form_id), [row.side]: row.file_name });
    const names = new Map<number, StoredSampleFiles>();
    for (const [id, entry] of partial) if (entry.si && entry.bl) names.set(id, { si: entry.si, bl: entry.bl });
    return names;
  }

  private static withNames(forms: BlFormModel[], names: Map<number, StoredSampleFiles>): BlFormModel[] {
    return forms.map(form => names.has(form.id) ? { ...form, storedFiles: names.get(form.id) } : form);
  }

  private async findById(id: number): Promise<BlFormModel | null> {
    const [rows] = await pool.query<FormRow[]>(`SELECT ${COLUMNS} FROM tb_bl_form WHERE id = ?`, [id]);
    if (!rows[0]) return null;
    return BlFormRepository.withNames([BlFormRepository.toForm(rows[0])], await BlFormRepository.storedNames([id]))[0];
  }

  async findAll(): Promise<BlFormModel[]> {
    await this.ensureTable();
    const [rows] = await pool.query<FormRow[]>(`SELECT ${COLUMNS} FROM tb_bl_form ORDER BY carrier, id`);
    return BlFormRepository.withNames(rows.map(BlFormRepository.toForm), await BlFormRepository.storedNames());
  }

  /** True when the form is (still) there. */
  async exists(id: number): Promise<boolean> {
    await this.ensureTable();
    const [rows] = await pool.query<RowDataPacket[]>("SELECT id FROM tb_bl_form WHERE id = ?", [id]);
    return rows.length > 0;
  }

  /**
   * Keeps the sample SI and BL a form was taught on, replacing the ones kept before. One side per statement,
   * so a statement never carries both PDFs (MySQL's max_allowed_packet).
   */
  async saveSampleFiles(id: number, files: Record<SampleSide, { fileName: string; bytes: Buffer }>, actorId: string): Promise<StoredSampleFiles> {
    await this.ensureTable();
    for (const side of ["si", "bl"] as const) {
      await pool.execute(
        `INSERT INTO tb_bl_form_sample (form_id, side, file_name, pdf, updated_by) VALUES (?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE file_name = VALUES(file_name), pdf = VALUES(pdf), updated_by = VALUES(updated_by)`,
        [id, side, files[side].fileName, files[side].bytes, actorId]);
    }
    return { si: files.si.fileName, bl: files.bl.fileName };
  }

  /** One kept sample PDF of a form, or null when none is kept. */
  async findSampleFile(id: number, side: SampleSide): Promise<{ fileName: string; bytes: Buffer } | null> {
    await this.ensureTable();
    const [rows] = await pool.query<SampleFileRow[]>("SELECT file_name, pdf FROM tb_bl_form_sample WHERE form_id = ? AND side = ?", [id, side]);
    return rows[0] ? { fileName: rows[0].file_name, bytes: rows[0].pdf } : null;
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
    await pool.execute("DELETE FROM tb_bl_form_sample WHERE form_id = ?", [id]);
    await actionLogRepository.create(actorId, `ลบแม่แบบสายเรือ ${form.carrier}`);
    return form;
  }
}

export const blFormRepository = new BlFormRepository();
