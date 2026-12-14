-- Checks people reported as read wrongly (results page > ระบบอ่านผิด). Each keeps both documents as the
-- reader saw them (pages), so a developer can turn it into a test fixture without the PDFs. The app also
-- creates this table on first use when its database account may; run this where it may not.
CREATE TABLE IF NOT EXISTS tb_misread_report (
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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
