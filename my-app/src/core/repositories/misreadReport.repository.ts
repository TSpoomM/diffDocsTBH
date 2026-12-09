import type { ResultSetHeader, RowDataPacket } from "mysql2";
import type { MisreadReport, MisreadReportInput, MisreadReportSummary } from "@/core/models/compare/misreadReport.model";
import type { SiBlStatus } from "@/core/models/compare/siBl.model";
import { pool } from "@/lib/server/db";
import { actionLogRepository } from "./actionLog.repository";

type ReportRow = RowDataPacket & {
  id: number; check_id: string; check_label: string; status: string; expected: string; actual: string; correct_value: string;
  comment: string; carrier: string | null; si_file: string; bl_file: string; resolved: number; created_by: string;
  created_at: Date | string | null; pages?: string;
};

/** Same as scripts/migrations/010_misread_report.sql. */
const CREATE_TABLE = `CREATE TABLE IF NOT EXISTS tb_misread_report (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  check_id VARCHAR(60) NOT NULL,
  check_label VARCHAR(200) NOT NULL,
  status VARCHAR(20) NOT NULL,
  expected TEXT NOT NULL,
  actual TEXT NOT NULL,
  correct_value TEXT NOT NULL,
  comment TEXT NOT NULL,
  carrier VARCHAR(80) NULL,
  si_file VARCHAR(255) NOT NULL,
  bl_file VARCHAR(255) NOT NULL,
  pages LONGTEXT NOT NULL,
  resolved TINYINT(1) NOT NULL DEFAULT 0,
  created_by VARCHAR(50) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY ix_misread_report_resolved (resolved, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`;

const SUMMARY = "id, check_id, check_label, status, expected, actual, correct_value, comment, carrier, si_file, bl_file, resolved, created_by, created_at";

export class MisreadReportRepository {
  private ready: Promise<void> | null = null;

  /** Creates the table on first use (see SpellingWordRepository.ensureTable). */
  private ensureTable(): Promise<void> {
    this.ready ??= pool.query(CREATE_TABLE).then(() => undefined, error => {
      this.ready = null;
      throw error;
    });
    return this.ready;
  }

  private static toSummary(row: ReportRow): MisreadReportSummary {
    const at = row.created_at instanceof Date ? row.created_at.toISOString() : row.created_at;
    return {
      id: row.id, checkId: row.check_id, checkLabel: row.check_label, status: row.status as SiBlStatus,
      expected: row.expected, actual: row.actual, correctValue: row.correct_value, comment: row.comment, carrier: row.carrier,
      siFile: row.si_file, blFile: row.bl_file, resolved: Boolean(row.resolved), createdBy: row.created_by, createdAt: at ?? null,
    };
  }

  /** Newest first, open ones before resolved ones; without the documents (they are large). */
  async findAll(): Promise<MisreadReportSummary[]> {
    await this.ensureTable();
    const [rows] = await pool.query<ReportRow[]>(`SELECT ${SUMMARY} FROM tb_misread_report ORDER BY resolved, created_at DESC, id DESC LIMIT 500`);
    return rows.map(MisreadReportRepository.toSummary);
  }

  async findById(id: number): Promise<MisreadReport | null> {
    await this.ensureTable();
    const [rows] = await pool.query<ReportRow[]>(`SELECT ${SUMMARY}, pages FROM tb_misread_report WHERE id = ?`, [id]);
    if (!rows[0]) return null;
    return { ...MisreadReportRepository.toSummary(rows[0]), pages: JSON.parse(rows[0].pages ?? "{}") as MisreadReport["pages"] };
  }

  async create(report: MisreadReportInput, actorId: string): Promise<MisreadReportSummary> {
    await this.ensureTable();
    const [result] = await pool.execute<ResultSetHeader>(
      `INSERT INTO tb_misread_report (check_id, check_label, status, expected, actual, correct_value, comment, carrier, si_file, bl_file, pages, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [report.checkId, report.checkLabel, report.status, report.expected, report.actual, report.correctValue, report.comment,
        report.carrier, report.siFile, report.blFile, JSON.stringify(report.pages), actorId]);
    await actionLogRepository.create(actorId, `แจ้งระบบอ่านผิด: ${report.checkLabel} (${report.blFile})`);
    const [rows] = await pool.query<ReportRow[]>(`SELECT ${SUMMARY} FROM tb_misread_report WHERE id = ?`, [result.insertId]);
    return MisreadReportRepository.toSummary(rows[0]);
  }

  /** The report after the change, or null when it is gone. */
  async setResolved(id: number, resolved: boolean, actorId: string): Promise<MisreadReportSummary | null> {
    await this.ensureTable();
    const [result] = await pool.execute<ResultSetHeader>("UPDATE tb_misread_report SET resolved = ? WHERE id = ?", [resolved ? 1 : 0, id]);
    if (!result.affectedRows) return null;
    const [rows] = await pool.query<ReportRow[]>(`SELECT ${SUMMARY} FROM tb_misread_report WHERE id = ?`, [id]);
    await actionLogRepository.create(actorId, `${resolved ? "ปิด" : "เปิด"}รายงานระบบอ่านผิด #${id}`);
    return MisreadReportRepository.toSummary(rows[0]);
  }
}

export const misreadReportRepository = new MisreadReportRepository();
