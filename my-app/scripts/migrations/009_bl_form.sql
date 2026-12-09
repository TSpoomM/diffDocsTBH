-- BL forms people taught (forms page > สอนฟอร์มสายเรือใหม่): words that identify a carrier's form and
-- where each field's value sits, so a new carrier is read without a code change. The app also creates
-- this table on first use when its database account may; run this where it may not.
CREATE TABLE IF NOT EXISTS tb_bl_form (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  carrier VARCHAR(80) NOT NULL,
  keywords TEXT NOT NULL,
  page TINYINT UNSIGNED NOT NULL DEFAULT 1,
  boxes TEXT NOT NULL,
  created_by VARCHAR(50) NOT NULL,
  updated_by VARCHAR(50) NOT NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
