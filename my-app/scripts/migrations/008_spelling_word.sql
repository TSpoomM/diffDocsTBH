-- Words people add to the spelling check (compare page > คำศัพท์): a BL word one keystroke away from
-- one of them is flagged as a likely typo, and the word itself is never flagged. The app also creates
-- this table on first use when its database account may; run this where it may not.
CREATE TABLE IF NOT EXISTS tb_spelling_word (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  word VARCHAR(40) NOT NULL,
  created_by VARCHAR(50) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_spelling_word (word)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
