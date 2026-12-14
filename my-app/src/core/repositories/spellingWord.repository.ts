import type { ResultSetHeader, RowDataPacket } from "mysql2";
import type { SpellingWord } from "@/core/models/compare/spellingWord.model";
import { pool } from "@/lib/server/db";
import { actionLogRepository } from "./actionLog.repository";

type WordRow = RowDataPacket & { id: number; word: string; created_by: string; created_at: Date | string | null };

/** Same as scripts/migrations/008_spelling_word.sql. */
const CREATE_TABLE = `CREATE TABLE IF NOT EXISTS tb_spelling_word (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  word VARCHAR(40) NOT NULL,
  created_by VARCHAR(50) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_spelling_word (word)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`;

export class DuplicateSpellingWordError extends Error {}

export class SpellingWordRepository {
  private ready: Promise<void> | null = null;

  /**
   * Creates the table on first use, so the word list works without a manual migration. A database
   * account without CREATE rights fails here; the migration file is then run by hand. A failure is not
   * remembered, so the next call tries again.
   */
  private ensureTable(): Promise<void> {
    this.ready ??= pool.query(CREATE_TABLE).then(() => undefined, error => {
      this.ready = null;
      throw error;
    });
    return this.ready;
  }

  private static toWord(row: WordRow): SpellingWord {
    const at = row.created_at instanceof Date ? row.created_at.toISOString() : row.created_at;
    return { id: row.id, word: row.word, createdBy: row.created_by, createdAt: at ?? null };
  }

  async findAll(): Promise<SpellingWord[]> {
    await this.ensureTable();
    const [rows] = await pool.query<WordRow[]>("SELECT id, word, created_by, created_at FROM tb_spelling_word ORDER BY word");
    return rows.map(SpellingWordRepository.toWord);
  }

  async create(word: string, actorId: string): Promise<SpellingWord> {
    await this.ensureTable();
    try {
      const [result] = await pool.execute<ResultSetHeader>("INSERT INTO tb_spelling_word (word, created_by) VALUES (?, ?)", [word, actorId]);
      await actionLogRepository.create(actorId, `เพิ่มคำศัพท์ตรวจคำผิด: ${word}`);
      const [rows] = await pool.query<WordRow[]>("SELECT id, word, created_by, created_at FROM tb_spelling_word WHERE id = ?", [result.insertId]);
      return SpellingWordRepository.toWord(rows[0]);
    } catch (error) {
      if ((error as { code?: string }).code === "ER_DUP_ENTRY") throw new DuplicateSpellingWordError();
      throw error;
    }
  }

  /** The removed word, or null when it was already gone. */
  async deleteById(id: number, actorId: string): Promise<SpellingWord | null> {
    await this.ensureTable();
    const [rows] = await pool.query<WordRow[]>("SELECT id, word, created_by, created_at FROM tb_spelling_word WHERE id = ?", [id]);
    if (!rows[0]) return null;
    await pool.execute("DELETE FROM tb_spelling_word WHERE id = ?", [id]);
    await actionLogRepository.create(actorId, `ลบคำศัพท์ตรวจคำผิด: ${rows[0].word}`);
    return SpellingWordRepository.toWord(rows[0]);
  }
}

export const spellingWordRepository = new SpellingWordRepository();
